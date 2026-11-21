import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, BellOff, Bell, Lock, Pin, PinOff, Plus, Search, Trash2, WifiOff, ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { chatsQuery, notificationsQuery, profileQuery, qk, type ChatRow } from "@/lib/api";
import { chatTime, friendlyError, messagePreview } from "@/lib/format";
import { useIsOnline } from "@/lib/presence";
import { lockApp } from "@/lib/unlock";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { EmptyState, IconButton, ListSkeleton } from "@/components/hush/ScreenHeader";
import { BottomSheet } from "@/components/hush/BottomSheet";
import { Ticks, tickFor } from "@/components/hush/Ticks";
import { Wordmark } from "@/components/hush/Logo";
import { useLongPress } from "@/hooks/use-long-press";
import { useOnline } from "@/hooks/use-online";
import { cn } from "@/lib/utils";
import clayBubbles from "@/assets/clay-chat-bubbles.png";

export const Route = createFileRoute("/_authenticated/_unlocked/_tabs/chats")({
  head: () => ({ meta: [{ title: "Hush" }, { name: "description", content: "Your chats" }, { property: "og:title", content: "Hush" }, { property: "og:description", content: "Your chats" }, { name: "robots", content: "noindex" }] }),
  component: ChatsTab,
});

function ChatsTab() {
  const { user } = Route.useRouteContext();
  const { data, isLoading, error, refetch } = useQuery(chatsQuery());
  const profile = useQuery(profileQuery(user.id));
  const notes = useQuery(notificationsQuery());
  const online = useOnline();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [showArchived, setShowArchived] = useState(false);
  const [actionFor, setActionFor] = useState<ChatRow | null>(null);
  const unreadNotes = (notes.data ?? []).filter((n) => !n.is_read).length;

  const visible = useMemo(() => {
    const rows = (data ?? []).filter((c) => !c.hidden);
    const needle = q.trim().toLowerCase().replace(/^@/, "");
    return rows.filter((c) => {
      if (showArchived ? !c.archived : c.archived) return false;
      if (filter === "unread" && c.unread_count === 0) return false;
      if (needle && !c.other_display_name.toLowerCase().includes(needle) && !c.other_username.includes(needle)) return false;
      return true;
    });
  }, [data, q, filter, showArchived]);
  const archivedCount = (data ?? []).filter((c) => c.archived && !c.hidden).length;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <header className="flex h-16 shrink-0 items-center gap-2 px-4">
        {showArchived ? (
          <>
            <IconButton label="Back" onClick={() => setShowArchived(false)}>
              <ChevronLeft className="h-5 w-5" />
            </IconButton>
            <h1 className="flex-1 font-display text-lg font-semibold">Archived</h1>
          </>
        ) : (
          <>
            <Link
              to="/settings"
              aria-label="Open profile and settings"
              title="Profile & Settings"
              className="clay-sm squish flex items-center gap-2.5 rounded-full p-1 pr-3"
            >
              <UserAvatar
                path={profile.data?.avatar_url}
                name={profile.data?.display_name || user.email || "Me"}
                seed={user.id}
                size={34}
              />
              <Wordmark className="text-foreground" />
            </Link>
            <div className="flex-1" />
            <Link
              to="/new-chat"
              aria-label="New chat"
              title="New chat"
              className="clay-primary squish flex h-10 w-10 items-center justify-center rounded-full"
            >
              <Plus className="h-5 w-5" strokeWidth={2.5} />
            </Link>
            <Link
              to="/updates"
              aria-label="Notifications"
              title="Notifications"
              className="clay-sm squish relative flex h-10 w-10 items-center justify-center rounded-full text-foreground"
            >
              <Bell className="h-5 w-5" />
              {unreadNotes > 0 && (
                <span className="clay-primary absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold">
                  {unreadNotes > 99 ? "99+" : unreadNotes}
                </span>
              )}
            </Link>
            <IconButton label="Lock now" onClick={lockApp}>
              <Lock className="h-5 w-5" />
            </IconButton>
          </>
        )}
      </header>

      {!online && (
        <div className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
          <WifiOff className="h-4 w-4" /> You're offline. Messages will refresh when you reconnect.
        </div>
      )}

      <div className="px-4 pb-2">
        <label className="clay-sm flex h-12 items-center gap-2.5 rounded-full px-4 text-muted-foreground">
          <Search className="h-4 w-4" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats..." className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground" />
        </label>
        {!showArchived && (
          <div className="mt-3 flex gap-2.5">
            {(["all", "unread"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "squish inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold capitalize",
                  filter === f ? "clay-primary" : "clay-sm text-foreground",
                )}
              >
                {f === "unread" && <span className={cn("h-2 w-2 rounded-full", filter === f ? "bg-primary-foreground" : "bg-primary")} />}
                {f}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-24">
        {!showArchived && archivedCount > 0 && !q && (
          <button type="button" onClick={() => setShowArchived(true)} className="clay-sm squish mx-4 mb-2.5 flex w-[calc(100%-2rem)] items-center gap-4 rounded-2xl px-4 py-3 text-sm font-semibold">
            <Archive className="h-5 w-5 text-primary" /> Archived
            <span className="ml-auto text-xs font-semibold text-primary">{archivedCount}</span>
          </button>
        )}
        {isLoading ? (
          <ListSkeleton />
        ) : error ? (
          <EmptyState icon={<WifiOff className="h-7 w-7" />} title="Couldn't load chats" body={friendlyError(error)} action={<button className="font-semibold text-primary" onClick={() => refetch()}>Try again</button>} />
        ) : visible.length === 0 ? (
          q || filter !== "all" || showArchived ? (
            <p className="px-6 py-10 text-center text-sm text-muted-foreground">No chats match.</p>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-8 py-12 text-center animate-fade-in">
              <img src={clayBubbles} alt="" className="mb-4 h-36 w-36 object-contain drop-shadow-md" />
              <h2 className="font-display text-lg font-bold">Start a new conversation</h2>
              <p className="mt-1.5 max-w-xs text-sm text-muted-foreground">Send a message to your friends and stay connected.</p>
              <Link to="/new-chat" className="clay-primary squish mt-5 inline-flex h-11 items-center rounded-full px-6 text-sm font-semibold">
                Start a new chat
              </Link>
            </div>
          )
        ) : (
          <ul className="space-y-3 px-4 pt-1">
            {visible.map((c) => (
              <ChatItem key={c.conversation_id} chat={c} me={user.id} onActions={() => setActionFor(c)} />
            ))}
          </ul>
        )}
      </div>

      <ChatActions chat={actionFor} onClose={() => setActionFor(null)} />
    </div>
  );
}

function ChatItem({ chat: c, me, onActions }: { chat: ChatRow; me: string; onActions: () => void }) {
  const navigate = useNavigate();
  const isOnline = useIsOnline(c.other_id);
  const lp = useLongPress(onActions, 500);
  const mine = c.last_message_sender_id === me;
  return (
    <li>
      <button
        type="button"
        {...lp}
        onContextMenu={(e) => {
          e.preventDefault();
          onActions();
        }}
        onClick={() => {
          if (lp.firedRef.current) return;
          navigate({ to: "/chat/$conversationId", params: { conversationId: c.conversation_id } });
        }}
        className={cn(
          "clay squish flex w-full items-center gap-3.5 rounded-[24px] px-3.5 py-3 text-left",
          c.unread_count > 0 && "bg-bubble-out/70",
        )}
      >
        <UserAvatar path={c.other_avatar_url} name={c.other_display_name} seed={c.other_id} size={52} online={isOnline} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="flex-1 truncate font-semibold">{c.other_display_name}</span>
            <span className={cn("shrink-0 text-xs", c.unread_count > 0 ? "font-semibold text-primary" : "text-muted-foreground")}>
              {chatTime(c.last_message_created_at ?? c.last_activity_at)}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
            {mine && c.last_message_created_at && !c.last_message_deleted && (
              <Ticks state={tickFor(c.last_message_created_at, c.other_delivered_at, c.other_seen_at)} />
            )}
            <span className={cn("flex-1 truncate", c.last_message_deleted && "italic")}>
              {c.i_blocked
                ? "Blocked"
                : c.last_message_id
                  ? messagePreview(c.last_message_type, c.last_message_content, c.last_message_deleted)
                  : "Say hello 👋"}
            </span>
            {c.muted && <BellOff className="h-3.5 w-3.5 shrink-0" aria-label="Muted" />}
            {c.pinned && <Pin className="h-3.5 w-3.5 shrink-0" aria-label="Pinned" />}
            {c.unread_count > 0 && (
              <span className="clay-primary flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-bold">
                {c.unread_count}
              </span>
            )}
          </div>
        </div>
      </button>
    </li>
  );
}

function ChatActions({ chat, onClose }: { chat: ChatRow | null; onClose: () => void }) {
  const qc = useQueryClient();
  const update = async (patch: { pinned?: boolean; archived?: boolean; muted?: boolean; hidden?: boolean; cleared_at?: string }) => {
    if (!chat) return;
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("conversation_members").update(patch).eq("conversation_id", chat.conversation_id).eq("user_id", u.user!.id);
    if (error) toast.error(friendlyError(error));
    qc.invalidateQueries({ queryKey: qk.chats });
    onClose();
  };
  const rows = chat
    ? [
        { label: chat.pinned ? "Unpin chat" : "Pin chat", Icon: chat.pinned ? PinOff : Pin, run: () => update({ pinned: !chat.pinned }) },
        { label: chat.muted ? "Unmute notifications" : "Mute notifications", Icon: chat.muted ? Bell : BellOff, run: () => update({ muted: !chat.muted }) },
        { label: chat.archived ? "Unarchive chat" : "Archive chat", Icon: chat.archived ? ArchiveRestore : Archive, run: () => update({ archived: !chat.archived }) },
        {
          label: "Delete chat",
          Icon: Trash2,
          danger: true,
          run: () => update({ hidden: true, cleared_at: new Date().toISOString(), pinned: false }),
        },
      ]
    : [];
  return (
    <BottomSheet open={!!chat} onOpenChange={(v) => !v && onClose()} title={chat?.other_display_name ?? ""} description={chat ? `@${chat.other_username}` : undefined}>
      <div className="space-y-1">
        {rows.map((r) => (
          <button key={r.label} type="button" onClick={r.run} className={cn("flex w-full items-center gap-4 rounded-xl px-3 py-3.5 text-left font-medium hover:bg-muted", r.danger && "text-destructive")}>
            <r.Icon className="h-5 w-5" /> {r.label}
          </button>
        ))}
        <p className="px-3 pt-2 text-xs text-muted-foreground">Deleting removes the chat history from your device view only. It reappears if a new message arrives.</p>
      </div>
    </BottomSheet>
  );
}
