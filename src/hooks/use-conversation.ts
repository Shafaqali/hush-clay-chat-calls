import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Message, Reaction } from "@/lib/api";

export type UIMessage = Message & { _status?: "sending" | "failed" | undefined; _localUrl?: string | undefined; _file?: File | undefined };

const PAGE = 40;

function sortByTime(a: UIMessage, b: UIMessage) {
  return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
}

export function safeFileName(name: string) {
  return name.replace(/[^\w.-]+/g, "_").slice(-80) || "file";
}

export function kindForFile(file: File): Message["message_type"] {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  return "file";
}

export function useConversation(conversationId: string, me: string, clearedAt: string | null | undefined, ready: boolean) {
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idsRef = useRef(new Set<string>());

  const upsert = useCallback((rows: UIMessage[]) => {
    setMessages((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      for (const r of rows) {
        const existing = map.get(r.id);
        map.set(r.id, existing?._localUrl && !r._localUrl ? { ...r, _localUrl: existing._localUrl } : r);
      }
      const next = Array.from(map.values()).sort(sortByTime);
      idsRef.current = new Set(next.map((m) => m.id));
      return next;
    });
  }, []);

  const fetchReactions = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      const { data } = await supabase.from("message_reactions").select("*").eq("conversation_id", conversationId).in("message_id", ids);
      if (data) {
        setReactions((prev) => {
          const keep = prev.filter((r) => !ids.includes(r.message_id));
          return [...keep, ...data];
        });
      }
    },
    [conversationId],
  );

  const fetchPage = useCallback(
    async (before?: string) => {
      let q = supabase.from("messages").select("*").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(PAGE);
      if (before) q = q.lt("created_at", before);
      if (clearedAt) q = q.gt("created_at", clearedAt);
      const { data, error: e } = await q;
      if (e) throw e;
      return data ?? [];
    },
    [conversationId, clearedAt],
  );

  const loadLatest = useCallback(async () => {
    try {
      setError(null);
      const rows = await fetchPage();
      upsert(rows);
      setHasMore(rows.length === PAGE);
      await fetchReactions(rows.map((r) => r.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load messages");
    } finally {
      setLoading(false);
    }
  }, [fetchPage, upsert, fetchReactions]);

  useEffect(() => {
    if (!ready) return;
    setMessages([]);
    setReactions([]);
    setLoading(true);
    loadLatest();
  }, [ready, loadLatest]);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMore || !messages.length) return;
    setLoadingOlder(true);
    try {
      const rows = await fetchPage(messages[0]!.created_at);
      upsert(rows);
      setHasMore(rows.length === PAGE);
      await fetchReactions(rows.map((r) => r.id));
    } finally {
      setLoadingOlder(false);
    }
  }, [loadingOlder, hasMore, messages, fetchPage, upsert, fetchReactions]);

  // Realtime
  useEffect(() => {
    if (!ready) return;
    const channel = supabase
      .channel(`conv-${conversationId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` }, (payload) => {
        if (payload.eventType === "DELETE") return;
        upsert([payload.new as Message]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions", filter: `conversation_id=eq.${conversationId}` }, (payload) => {
        if (payload.eventType === "DELETE") return;
        const r = payload.new as Reaction;
        setReactions((prev) => [...prev.filter((x) => !(x.message_id === r.message_id && x.user_id === r.user_id)), r]);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "message_reactions" }, (payload) => {
        const old = payload.old as Partial<Reaction>;
        if (!old.message_id || !idsRef.current.has(old.message_id)) return;
        setReactions((prev) => prev.filter((x) => !(x.message_id === old.message_id && x.user_id === old.user_id)));
      })
      .subscribe((status) => {
        // Catch up on anything missed while disconnected
        if (status === "SUBSCRIBED") loadLatest();
      });
    const onOnline = () => loadLatest();
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      supabase.removeChannel(channel);
    };
  }, [ready, conversationId, upsert, loadLatest]);

  const baseMessage = (id: string): UIMessage => ({
    id,
    conversation_id: conversationId,
    sender_id: me,
    content: null,
    message_type: "text",
    reply_to_id: null,
    forwarded: false,
    attachment_path: null,
    attachment_name: null,
    attachment_size: null,
    attachment_mime: null,
    duration_ms: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    edited_at: null,
    deleted_at: null,
    _status: "sending",
  });

  const insertRow = useCallback(
    async (m: UIMessage) => {
      const { _status, _localUrl, _file, created_at, updated_at, edited_at, deleted_at, ...row } = m;
      void _status; void _localUrl; void _file; void created_at; void updated_at; void edited_at; void deleted_at;
      const { data, error: e } = await supabase.from("messages").insert(row).select().single();
      if (e) throw e;
      return data as Message;
    },
    [],
  );

  const deliver = useCallback(
    async (m: UIMessage) => {
      upsert([{ ...m, _status: "sending" }]);
      try {
        let msg = m;
        if (m._file && !m.attachment_path?.includes("/")) {
          const path = `${conversationId}/${m.id}-${safeFileName(m._file.name)}`;
          const { error: upErr } = await supabase.storage.from("chat-media").upload(path, m._file, { contentType: m._file.type || "application/octet-stream" });
          if (upErr && !/exists/i.test(upErr.message)) throw upErr;
          msg = { ...m, attachment_path: path };
        }
        const saved = await insertRow(msg);
        upsert([{ ...saved, _localUrl: m._localUrl }]);
      } catch {
        upsert([{ ...m, _status: "failed" }]);
      }
    },
    [conversationId, insertRow, upsert],
  );

  const sendText = useCallback(
    (text: string, replyTo: string | null) => {
      const m = { ...baseMessage(crypto.randomUUID()), content: text, reply_to_id: replyTo };
      void deliver(m);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deliver],
  );

  const sendFile = useCallback(
    (file: File, opts: { caption?: string | undefined; replyTo?: string | null | undefined; durationMs?: number | undefined; kind?: Message["message_type"] | undefined }) => {
      const id = crypto.randomUUID();
      const kind = opts.kind ?? kindForFile(file);
      const m: UIMessage = {
        ...baseMessage(id),
        message_type: kind,
        content: opts.caption?.trim() || null,
        reply_to_id: opts.replyTo ?? null,
        attachment_name: file.name,
        attachment_size: file.size,
        attachment_mime: file.type || null,
        duration_ms: opts.durationMs ?? null,
        _file: file,
        _localUrl: kind === "image" || kind === "video" || kind === "audio" ? URL.createObjectURL(file) : undefined,
      };
      void deliver(m);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deliver],
  );

  const retry = useCallback((m: UIMessage) => void deliver(m), [deliver]);

  const edit = useCallback(async (id: string, content: string) => {
    const { data, error: e } = await supabase.from("messages").update({ content }).eq("id", id).select().single();
    if (e) throw e;
    upsert([data as Message]);
  }, [upsert]);

  const remove = useCallback(async (m: UIMessage) => {
    if (m._status === "failed") {
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
      return;
    }
    const path = m.attachment_path;
    const { data, error: e } = await supabase.from("messages").update({ deleted_at: new Date().toISOString() }).eq("id", m.id).select().single();
    if (e) throw e;
    upsert([data as Message]);
    void path; // attachments stay in storage only until cleanup; the row no longer references them
  }, [upsert]);

  const react = useCallback(
    async (messageId: string, emoji: string) => {
      const mine = reactions.find((r) => r.message_id === messageId && r.user_id === me);
      if (mine && mine.emoji === emoji) {
        setReactions((prev) => prev.filter((r) => r !== mine));
        await supabase.from("message_reactions").delete().eq("message_id", messageId).eq("user_id", me);
        return;
      }
      const row = { message_id: messageId, conversation_id: conversationId, user_id: me, emoji, created_at: new Date().toISOString() };
      setReactions((prev) => [...prev.filter((r) => !(r.message_id === messageId && r.user_id === me)), row]);
      const { error: e } = await supabase.from("message_reactions").upsert(row, { onConflict: "message_id,user_id" });
      if (e) {
        setReactions((prev) => prev.filter((r) => !(r.message_id === messageId && r.user_id === me)));
        throw e;
      }
    },
    [reactions, me, conversationId],
  );

  return { messages, reactions, loading, loadingOlder, hasMore, error, loadOlder, sendText, sendFile, retry, edit, remove, react, reload: loadLatest };
}

/** Forward a message into another conversation (attachments are copied, not shared). */
export async function forwardMessage(m: Message, targetConversation: string) {
  let attachment_path: string | null = null;
  const id = crypto.randomUUID();
  if (m.attachment_path) {
    const name = m.attachment_path.split("/").slice(1).join("/").replace(/^[0-9a-f-]{36}-/, "");
    attachment_path = `${targetConversation}/${id}-${safeFileName(name)}`;
    const { error } = await supabase.storage.from("chat-media").copy(m.attachment_path, attachment_path);
    if (error) throw error;
  }
  const { error } = await supabase.from("messages").insert({
    id,
    conversation_id: targetConversation,
    sender_id: (await supabase.auth.getUser()).data.user!.id,
    content: m.content,
    message_type: m.message_type,
    forwarded: true,
    attachment_path,
    attachment_name: m.attachment_name,
    attachment_size: m.attachment_size,
    attachment_mime: m.attachment_mime,
    duration_ms: m.duration_ms,
  });
  if (error) throw error;
}
