import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { isUnlocked, lockApp, useUnlocked } from "@/lib/unlock";
import { chatsQuery, qk, settingsQuery, type ChatRow, type Message, type NotificationRow } from "@/lib/api";
import { activeConversationId, setOnline } from "@/lib/presence";
import { applyAppIcon, applyTheme, secretNotification, type AppIconKey, type ThemePref } from "@/lib/theme";
import { messagePreview } from "@/lib/format";
import { hangUp, inCall, receiveCall, setCallUser } from "@/lib/call";
import type { CallRow } from "@/lib/call-format";
import { CallScreen } from "@/components/hush/call/CallScreen";

export const Route = createFileRoute("/_authenticated/_unlocked")({
  beforeLoad: () => {
    if (!isUnlocked()) throw redirect({ to: "/lock" });
  },
  component: UnlockedLayout,
});

function UnlockedLayout() {
  const { user } = Route.useRouteContext();
  const unlocked = useUnlocked();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: settings } = useQuery(settingsQuery(user.id));
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Relock when locked elsewhere (sign-out, "Lock now", auto-lock)
  useEffect(() => {
    if (!unlocked) navigate({ to: "/lock", replace: true });
  }, [unlocked, navigate]);

  useEffect(() => {
    if (!settings) return;
    applyTheme(settings.theme as ThemePref);
    applyAppIcon(settings.app_icon as AppIconKey, false);
    document.title = "Hush";
  }, [settings]);

  // Auto-lock after the app has been in the background
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt) {
        const limit = (settingsRef.current?.auto_lock_seconds ?? 30) * 1000;
        if (Date.now() - hiddenAt >= limit && !inCall()) lockApp();
        hiddenAt = 0;
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Presence: last seen heartbeat + online indicator
  const onlineVisible = settings?.online_visible ?? true;
  useEffect(() => {
    supabase.rpc("touch_presence");
    supabase.rpc("mark_all_delivered");
    const id = setInterval(() => {
      if (!document.hidden) supabase.rpc("touch_presence");
    }, 60_000);
    const channel = supabase.channel("presence:online", { config: { presence: { key: user.id } } });
    channel
      .on("presence", { event: "sync" }, () => setOnline(Object.keys(channel.presenceState())))
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED" && onlineVisible) await channel.track({ at: Date.now() });
      });
    return () => {
      clearInterval(id);
      supabase.rpc("touch_presence");
      supabase.removeChannel(channel);
    };
  }, [user.id, onlineVisible]);

  // Inbox realtime: messages, receipts, requests, notifications
  useEffect(() => {
    let deliverTimer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`inbox-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const m = payload.new as Message;
        qc.invalidateQueries({ queryKey: qk.chats });
        if (m.sender_id === user.id) return;
        if (!deliverTimer) {
          deliverTimer = setTimeout(() => {
            deliverTimer = null;
            supabase.rpc("mark_all_delivered");
          }, 800);
        }
        notifyMessage(m);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, () => {
        qc.invalidateQueries({ queryKey: qk.chats });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members" }, (payload) => {
        const row = (payload.new ?? payload.old) as { conversation_id?: string };
        qc.invalidateQueries({ queryKey: qk.chats });
        if (row?.conversation_id) qc.invalidateQueries({ queryKey: qk.chat(row.conversation_id) });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "contact_requests" }, () => {
        qc.invalidateQueries({ queryKey: qk.requests });
        qc.invalidateQueries({ queryKey: qk.chats });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "user_notifications" }, (payload) => {
        const n = payload.new as NotificationRow;
        qc.invalidateQueries({ queryKey: qk.notifications });
        if (n.user_id === user.id) toast(n.title, { description: n.body ?? undefined });
      })
      .subscribe();

    function notifyMessage(m: Message) {
      const s = settingsRef.current;
      const chats = qc.getQueryData<ChatRow[]>(qk.chats);
      const chat = chats?.find((c) => c.conversation_id === m.conversation_id);
      if (chat?.muted) return;
      if (s && !s.notifications_enabled) return;
      const isActive = activeConversationId === m.conversation_id && !document.hidden;
      if (isActive) return;
      const who = chat?.other_display_name ?? "New message";
      const body = s?.notification_previews === false ? "New message" : messagePreview(m.message_type, m.content, false);
      if (document.hidden && "Notification" in window && Notification.permission === "granted") {
        // Phone/system notification: disguised as the chosen app, no sender or message text.
        try {
          const secret = secretNotification(s?.app_icon);
          const n = new Notification(secret.title, { body: secret.body, icon: secret.icon, badge: secret.icon, tag: secret.tag });
          n.onclick = () => {
            window.focus();
            n.close();
          };
        } catch {
          /* some browsers only allow notifications from a service worker */
        }
      } else if (!document.hidden) {
        toast(s?.notification_previews === false ? "New message" : who, {
          description: s?.notification_previews === false ? undefined : body,
          action: { label: "Open", onClick: () => navigate({ to: "/chat/$conversationId", params: { conversationId: m.conversation_id } }) },
        });
      }
    }

    return () => {
      if (deliverTimer) clearTimeout(deliverTimer);
      supabase.removeChannel(channel);
    };
  }, [user.id, qc, navigate]);

  // Calls: ring when someone calls me, keep the Calls list fresh, hang up when the app locks
  useEffect(() => {
    setCallUser(user.id);
    const ring = async (c: CallRow) => {
      if (c.callee_id !== user.id || c.status !== "ringing") return;
      if (Date.now() - new Date(c.created_at).getTime() > 45_000) return;
      const chats = qc.getQueryData<ChatRow[]>(qk.chats);
      const chat = chats?.find((x) => x.conversation_id === c.conversation_id);
      let peer: { id: string; name: string; avatar: string | null } | null = chat ? { id: chat.other_id, name: chat.other_display_name, avatar: chat.other_avatar_url } : null;
      if (!peer) {
        const { data } = await supabase.from("profiles").select("id, display_name, avatar_url").eq("id", c.caller_id).maybeSingle();
        peer = { id: c.caller_id, name: data?.display_name ?? "Unknown", avatar: data?.avatar_url ?? null };
      }
      if (!peer) return;
      receiveCall(c, peer);
      const s = settingsRef.current;
      if (document.hidden && s?.notifications_enabled !== false && "Notification" in window && Notification.permission === "granted") {
        try {
          const secret = secretNotification(s?.app_icon);
          new Notification(secret.title, { body: secret.body, icon: secret.icon, tag: secret.tag });
        } catch {
          /* ignore */
        }
      }
    };
    const channel = supabase
      .channel(`calls-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "calls" }, (p) => {
        qc.invalidateQueries({ queryKey: qk.calls });
        void ring(p.new as CallRow);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "calls" }, () => {
        qc.invalidateQueries({ queryKey: qk.calls });
      })
      .subscribe();
    // A call may already be ringing when the app is unlocked
    void supabase
      .from("calls")
      .select("*")
      .eq("callee_id", user.id)
      .eq("status", "ringing")
      .gt("created_at", new Date(Date.now() - 45_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data?.[0]) void ring(data[0]);
      });
    return () => {
      supabase.removeChannel(channel);
      void hangUp();
    };
  }, [user.id, qc]);

  // Warm the chat list so notifications can name the sender
  useQuery(chatsQuery());

  if (!unlocked) return null;
  return (
    <>
      <Outlet />
      <CallScreen />
    </>
  );
}
