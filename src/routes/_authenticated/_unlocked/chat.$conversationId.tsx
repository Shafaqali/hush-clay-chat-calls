import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Ban, Bell, BellOff, ChevronDown, Flag, ImagePlus, Loader2, MoreVertical, Phone, RotateCcw, Search, ShieldCheck, Trash2, Video, X } from "lucide-react";
import { startCall } from "@/lib/call";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { chatQuery, qk, settingsQuery } from "@/lib/api";
import { dayLabel, friendlyError, lastSeenLabel } from "@/lib/format";
import { compressWallpaperFile, PRESET_WALLPAPERS, setChatWallpaper, useChatWallpaper } from "@/lib/wallpaper";
import { setActiveConversation, useIsOnline } from "@/lib/presence";
import { useConversation, type UIMessage } from "@/hooks/use-conversation";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { MessageBubble } from "@/components/hush/chat/MessageBubble";
import { Composer } from "@/components/hush/chat/Composer";
import { MessageActions } from "@/components/hush/chat/MessageActions";
import { ForwardSheet } from "@/components/hush/chat/ForwardSheet";
import { BottomSheet } from "@/components/hush/BottomSheet";
import { EmptyState } from "@/components/hush/ScreenHeader";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_unlocked/chat/$conversationId")({
  head: () => ({ meta: [{ title: "Chat — Hush" }, { name: "description", content: "Private chat" }, { property: "og:title", content: "Chat — Hush" }, { property: "og:description", content: "Private chat" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: ChatScreen,
});

const FONT = { small: "text-[14px] leading-5", medium: "text-[15px] leading-[1.35rem]", large: "text-[17px] leading-6" } as const;
const REPORT_REASONS = ["Spam", "Harassment", "Inappropriate content", "Impersonation", "Other"];

function ChatScreen() {
  const { conversationId } = Route.useParams();
  const { user } = Route.useRouteContext();
  const me = user.id;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const chatQ = useQuery(chatQuery(conversationId));
  const chat = chatQ.data;
  const { data: settings } = useQuery(settingsQuery(me));
  const conv = useConversation(conversationId, me, chat?.cleared_at, !!chat);
  const isOnline = useIsOnline(chat?.other_id);

  const [replyTo, setReplyTo] = useState<UIMessage | null>(null);
  const [editing, setEditing] = useState<UIMessage | null>(null);
  const [actionFor, setActionFor] = useState<UIMessage | null>(null);
  const [forwarding, setForwarding] = useState<UIMessage | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | "block" | "clear">(null);
  const [atBottom, setAtBottom] = useState(true);
  const { chatWallpaper, defaultCustomWallpaper } = useChatWallpaper(conversationId);
  const wallpaperInput = useRef<HTMLInputElement>(null);

  const swipeReply = useCallback((m: UIMessage) => {
    setEditing(null);
    setReplyTo(m);
  }, []);

  const scroller = useRef<HTMLDivElement>(null);
  const prevHeight = useRef(0);
  const prevCount = useRef(0);
  const initial = useRef(true);

  const canSend = !!chat && !chat.i_blocked && !chat.blocked_me;
  const byId = useMemo(() => new Map(conv.messages.map((m) => [m.id, m])), [conv.messages]);

  useEffect(() => {
    setActiveConversation(conversationId);
    return () => setActiveConversation(null);
  }, [conversationId]);

  // Read receipts: mark read when visible and new messages from the other person arrive
  const lastIncoming = [...conv.messages].reverse().find((m) => m.sender_id !== me)?.id;
  useEffect(() => {
    if (!chat) return;
    const mark = () => {
      if (document.hidden) return;
      supabase.rpc("mark_conversation_read", { p_conversation: conversationId }).then(() => qc.invalidateQueries({ queryKey: qk.chats }));
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [chat?.conversation_id, lastIncoming, conversationId, qc]); // eslint-disable-line react-hooks/exhaustive-deps

  // Typing indicator over a shared broadcast room
  const typingChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingSent = useRef(0);
  useEffect(() => {
    if (!chat) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const ch = supabase.channel(`typing:${conversationId}`);
    ch.on("broadcast", { event: "typing" }, ({ payload }) => {
      if (payload?.user_id === me) return;
      setTyping(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setTyping(false), 3500);
    }).subscribe();
    typingChannel.current = ch;
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(ch);
      typingChannel.current = null;
    };
  }, [chat?.conversation_id, conversationId, me]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stop showing "typing" once their message lands
  useEffect(() => setTyping(false), [lastIncoming]);

  const sendTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSent.current < 2000) return;
    lastTypingSent.current = now;
    typingChannel.current?.send({ type: "broadcast", event: "typing", payload: { user_id: me } });
  }, [me]);

  // Scroll management
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const count = conv.messages.length;
    if (initial.current && count) {
      el.scrollTop = el.scrollHeight;
      initial.current = false;
    } else if (prevHeight.current && el.scrollTop < 100 && count > prevCount.current && conv.messages[0]?.id !== undefined && !atBottom) {
      el.scrollTop = el.scrollHeight - prevHeight.current + el.scrollTop;
    } else if (count > prevCount.current) {
      const last = conv.messages[count - 1];
      if (atBottom || last?.sender_id === me) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
    prevHeight.current = el.scrollHeight;
    prevCount.current = count;
  }, [conv.messages, atBottom, me]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 120);
    if (el.scrollTop < 60 && conv.hasMore && !conv.loadingOlder) {
      prevHeight.current = el.scrollHeight;
      conv.loadOlder();
    }
  };

  const jumpTo = (id: string) => {
    const el = document.getElementById(`m-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlight(id);
      setTimeout(() => setHighlight(null), 1600);
    } else toast("That message is further back — scroll up to load it");
  };

  const search = useQuery({
    queryKey: ["msg-search", conversationId, searchQ],
    enabled: searchOpen && searchQ.trim().length >= 2,
    queryFn: async () => {
      let q = supabase
        .from("messages")
        .select("id, content, created_at, sender_id")
        .eq("conversation_id", conversationId)
        .is("deleted_at", null)
        .ilike("content", `%${searchQ.trim().replace(/[%_]/g, "\\$&")}%`)
        .order("created_at", { ascending: false })
        .limit(30);
      if (chat?.cleared_at) q = q.gt("created_at", chat.cleared_at);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

  const updateMembership = async (patch: { muted?: boolean; hidden?: boolean; cleared_at?: string }) => {
    const { error } = await supabase.from("conversation_members").update(patch).eq("conversation_id", conversationId).eq("user_id", me);
    if (error) { toast.error(friendlyError(error)); return; }
    qc.invalidateQueries({ queryKey: qk.chats });
    qc.invalidateQueries({ queryKey: qk.chat(conversationId) });
  };

  const toggleBlock = async () => {
    if (!chat) return;
    const fn = chat.i_blocked ? "unblock_user" : "block_user";
    const { error } = await supabase.rpc(fn, { p_user: chat.other_id });
    if (error) { toast.error(friendlyError(error)); return; }
    toast(chat.i_blocked ? "Unblocked" : `${chat.other_display_name} is blocked`);
    qc.invalidateQueries({ queryKey: qk.chats });
    qc.invalidateQueries({ queryKey: qk.chat(conversationId) });
    qc.invalidateQueries({ queryKey: qk.blocked });
  };

  if (chatQ.isLoading) {
    return (
      <div className="app-frame items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!chat) {
    return (
      <div className="app-frame">
        <EmptyState icon={<ShieldCheck className="h-7 w-7" />} title="Chat not available" body="This chat doesn't exist or you're not part of it." action={<Link to="/chats" className="font-semibold text-primary">Back to chats</Link>} />
      </div>
    );
  }

  const canCall = canSend;
  const call = (type: "voice" | "video") => {
    startCall(conversationId, type, { id: chat.other_id, name: chat.other_display_name, avatar: chat.other_avatar_url }).catch((e) =>
      toast.error(friendlyError(e)),
    );
  };
  const status = typing ? "typing…" : isOnline ? "online" : lastSeenLabel(chat.other_last_seen_at) ?? `@${chat.other_username}`;
  const authorName = (m: UIMessage | null | undefined) => (m ? (m.sender_id === me ? "You" : chat.other_display_name) : "");
  const customImageUrl = chatWallpaper?.kind === "image" ? chatWallpaper.value : !chatWallpaper ? defaultCustomWallpaper : null;
  const presetKey = chatWallpaper?.kind === "preset" ? chatWallpaper.value : settings?.wallpaper ?? "pattern";
  const wallpaper = customImageUrl ? "" : `wallpaper-${presetKey}`;
  const textClass = FONT[(settings?.font_size as keyof typeof FONT) ?? "medium"];

  const onPickWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await compressWallpaperFile(file);
      setChatWallpaper(conversationId, { kind: "image", value: dataUrl });
      toast.success("Custom wallpaper updated");
      setWallpaperOpen(false);
    } catch (err) {
      toast.error(friendlyError(err));
    }
  };

  return (
    <div className="app-frame">
      {/* Header */}
      {searchOpen ? (
        <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border/60 px-2">
          <button type="button" aria-label="Close search" onClick={() => { setSearchOpen(false); setSearchQ(""); }} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
          <input autoFocus value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Search messages" className="h-10 flex-1 bg-transparent outline-none" aria-label="Search messages" />
        </header>
      ) : (
        <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border/60 bg-background px-1">
          <button type="button" aria-label="Back" onClick={() => navigate({ to: "/chats" })} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => setProfileOpen(true)} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-1 pr-2 text-left">
            <UserAvatar path={chat.other_avatar_url} name={chat.other_display_name} seed={chat.other_id} size={38} online={isOnline} />
            <div className="min-w-0">
              <div className="truncate font-semibold leading-tight">{chat.other_display_name}</div>
              <div className={cn("truncate text-xs", typing || isOnline ? "text-primary" : "text-muted-foreground")}>{status}</div>
            </div>
          </button>
          {canCall && (
            <>
              <button type="button" aria-label="Video call" onClick={() => call("video")} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted">
                <Video className="h-5 w-5" />
              </button>
              <button type="button" aria-label="Voice call" onClick={() => call("voice")} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted">
                <Phone className="h-5 w-5" />
              </button>
            </>
          )}
          <button type="button" aria-label="Search messages" onClick={() => setSearchOpen(true)} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted">
            <Search className="h-5 w-5" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Chat options" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted">
                <MoreVertical className="h-5 w-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={() => setWallpaperOpen(true)}>
                <ImagePlus /> Chat wallpaper
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => updateMembership({ muted: !chat.muted })}>
                {chat.muted ? <Bell /> : <BellOff />} {chat.muted ? "Unmute" : "Mute notifications"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setConfirm("clear")}>
                <Trash2 /> Clear chat
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => (chat.i_blocked ? toggleBlock() : setConfirm("block"))} className="text-destructive">
                <Ban /> {chat.i_blocked ? "Unblock" : "Block"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setReportOpen(true)} className="text-destructive">
                <Flag /> Report
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
      )}

      {/* Messages */}
      <div className="relative min-h-0 flex-1">
        {searchOpen && searchQ.trim().length >= 2 && (
          <div className="absolute inset-x-0 top-0 z-10 max-h-[60%] overflow-y-auto border-b border-border bg-background shadow-soft">
            {search.isLoading ? (
              <p className="p-4 text-sm text-muted-foreground">Searching…</p>
            ) : !search.data?.length ? (
              <p className="p-4 text-sm text-muted-foreground">No messages found</p>
            ) : (
              search.data.map((r) => (
                <button key={r.id} type="button" onClick={() => { setSearchOpen(false); jumpTo(r.id); }} className="block w-full border-b border-border/50 px-4 py-2.5 text-left hover:bg-muted">
                  <div className="text-xs text-muted-foreground">
                    {r.sender_id === me ? "You" : chat.other_display_name} · {dayLabel(r.created_at)}
                  </div>
                  <div className="line-clamp-2 text-sm">{r.content}</div>
                </button>
              ))
            )}
          </div>
        )}
        <div
          ref={scroller}
          onScroll={onScroll}
          className={cn("h-full overflow-y-auto py-3", wallpaper)}
          style={
            customImageUrl
              ? {
                  backgroundImage: `linear-gradient(to bottom, oklch(0 0 0 / 12%), oklch(0 0 0 / 18%)), url(${customImageUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        >
          {conv.loadingOlder && <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-muted-foreground" />}
          {!conv.hasMore && !conv.loading && (
            <div className="mx-auto mb-4 max-w-[85%] rounded-xl bg-background/80 px-3 py-2 text-center text-xs text-muted-foreground shadow-soft">
              <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-primary" />
              Only you and {chat.other_display_name} can read this chat. Messages are protected by access rules on our servers; they are not end-to-end encrypted.
            </div>
          )}
          {conv.loading ? (
            <div className="space-y-3 px-3">
              {[60, 40, 70, 50].map((w, i) => (
                <div key={i} className={cn("flex", i % 2 ? "justify-end" : "justify-start")}>
                  <div className="h-9 animate-pulse rounded-2xl bg-background/70" style={{ width: `${w}%` }} />
                </div>
              ))}
            </div>
          ) : conv.error ? (
            <div className="px-6 py-10 text-center text-sm">
              <p className="text-destructive">{friendlyError(conv.error)}</p>
              <button className="mt-2 font-semibold text-primary" onClick={() => conv.reload()}>Try again</button>
            </div>
          ) : conv.messages.length === 0 ? (
            <div className="mx-auto mt-16 max-w-xs rounded-2xl bg-background/85 p-5 text-center shadow-soft">
              <div className="text-3xl">👋</div>
              <p className="mt-2 text-sm text-muted-foreground">You're connected with {chat.other_display_name}. Say hello!</p>
            </div>
          ) : (
            conv.messages.map((m, i) => {
              const prev = conv.messages[i - 1];
              const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
              const reply = m.reply_to_id ? byId.get(m.reply_to_id) : null;
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <div className="my-3 flex justify-center">
                      <span className="rounded-lg bg-background/85 px-3 py-1 text-[11px] font-semibold text-muted-foreground shadow-soft">{dayLabel(m.created_at)}</span>
                    </div>
                  )}
                  <MessageBubble
                    m={m}
                    mine={m.sender_id === me}
                    reply={reply}
                    replyAuthor={authorName(reply)}
                    reactions={conv.reactions.filter((r) => r.message_id === m.id)}
                    otherDelivered={chat.other_delivered_at}
                    otherSeen={chat.other_seen_at}
                    autoDownload={settings?.auto_download_media ?? true}
                    highlighted={highlight === m.id}
                    textClass={textClass}
                    onActions={setActionFor}
                    onReply={canSend ? swipeReply : undefined}
                    onRetry={conv.retry}
                    onOpenImage={setViewer}
                    onJump={jumpTo}
                  />
                </Fragment>
              );
            })
          )}
          {typing && (
            <div className="flex px-3">
              <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-bubble-in px-3.5 py-3 shadow-soft" aria-label="typing">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-1.5 w-1.5 rounded-full bg-muted-foreground animate-typing" style={{ animationDelay: `${i * 0.15}s` }} />
                ))}
              </div>
            </div>
          )}
        </div>
        {!atBottom && (
          <button
            type="button"
            aria-label="Scroll to latest"
            onClick={() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" })}
            className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-background text-foreground shadow-soft"
          >
            <ChevronDown className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Composer */}
      <input ref={wallpaperInput} type="file" accept="image/*" className="hidden" onChange={onPickWallpaper} />
      <BottomSheet
        open={wallpaperOpen}
        onOpenChange={setWallpaperOpen}
        title="Chat wallpaper"
        description={`Personal wallpaper for ${chat.other_display_name}`}
      >
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => wallpaperInput.current?.click()}
            className="clay-primary squish flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold"
          >
            <ImagePlus className="h-4 w-4" /> Upload photo from device
          </button>
          <div className="grid grid-cols-4 gap-3">
            {PRESET_WALLPAPERS.map((w) => {
              const active = !customImageUrl && presetKey === w;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    setChatWallpaper(conversationId, { kind: "preset", value: w });
                    toast.success("Wallpaper updated");
                    setWallpaperOpen(false);
                  }}
                  className="flex flex-col items-center gap-1.5"
                >
                  <span className={cn(`wallpaper-${w}`, "clay-sm h-16 w-full rounded-2xl border border-border ring-offset-2 ring-offset-background", active && "ring-2 ring-primary")} />
                  <span className="text-[11px] font-medium capitalize text-muted-foreground">{w}</span>
                </button>
              );
            })}
          </div>
          {chatWallpaper && (
            <button
              type="button"
              onClick={() => {
                setChatWallpaper(conversationId, null);
                toast.success("Reset to default wallpaper");
                setWallpaperOpen(false);
              }}
              className="clay-sm squish flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-medium text-foreground"
            >
              <RotateCcw className="h-4 w-4" /> Reset to default
            </button>
          )}
        </div>
      </BottomSheet>
      {canSend ? (
        <Composer
          replyTo={replyTo}
          replyAuthor={authorName(replyTo)}
          editing={editing}
          onCancelContext={() => {
            setReplyTo(null);
            setEditing(null);
          }}
          onSendText={(t) => {
            conv.sendText(t, replyTo?.id ?? null);
            setReplyTo(null);
          }}
          onSendFile={(f, caption, ms) => {
            conv.sendFile(f, { caption, replyTo: replyTo?.id ?? null, durationMs: ms });
            setReplyTo(null);
          }}
          onEdit={async (t) => {
            if (!editing) return;
            await conv.edit(editing.id, t);
            setEditing(null);
          }}
          onTyping={sendTyping}
        />
      ) : (
        <div className="shrink-0 border-t border-border/60 bg-background px-4 py-4 text-center text-sm text-muted-foreground pb-safe">
          {chat.i_blocked ? (
            <>
              You blocked {chat.other_display_name}.{" "}
              <button type="button" className="font-semibold text-primary" onClick={toggleBlock}>
                Unblock
              </button>
            </>
          ) : (
            "You can't send messages to this contact."
          )}
        </div>
      )}

      <MessageActions
        m={actionFor}
        me={me}
        canSend={canSend}
        reactions={conv.reactions}
        onClose={() => setActionFor(null)}
        onReact={async (e) => {
          const m = actionFor;
          setActionFor(null);
          if (m) conv.react(m.id, e).catch((err) => toast.error(friendlyError(err)));
        }}
        onReply={() => {
          setReplyTo(actionFor);
          setEditing(null);
          setActionFor(null);
        }}
        onForward={() => {
          setForwarding(actionFor);
          setActionFor(null);
        }}
        onEdit={() => {
          setEditing(actionFor);
          setReplyTo(null);
          setActionFor(null);
        }}
        onDelete={async () => {
          const m = actionFor;
          setActionFor(null);
          if (m) conv.remove(m).catch((err) => toast.error(friendlyError(err)));
        }}
      />
      <ForwardSheet m={forwarding} onClose={() => setForwarding(null)} />

      <Dialog open={!!viewer} onOpenChange={(v) => !v && setViewer(null)}>
        <DialogContent className="max-w-[95vw] border-0 bg-transparent p-0 shadow-none">
          <DialogTitle className="sr-only">Photo</DialogTitle>
          {viewer && <img src={viewer} alt="" className="max-h-[85vh] w-full rounded-xl object-contain" />}
        </DialogContent>
      </Dialog>

      <BottomSheet open={profileOpen} onOpenChange={setProfileOpen} title="Contact info">
        <ContactInfo chatName={chat.other_display_name} otherId={chat.other_id} avatar={chat.other_avatar_url} username={chat.other_username} />
      </BottomSheet>

      <ReportSheet open={reportOpen} onOpenChange={setReportOpen} reportedId={chat.other_id} name={chat.other_display_name} me={me} onBlock={() => setConfirm("block")} />

      <AlertDialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "block" ? `Block ${chat.other_display_name}?` : "Clear this chat?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "block"
                ? "Blocked contacts can't message you or send you requests. They won't be told."
                : "Messages are removed from your view only. The other person keeps their copy."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                if (confirm === "block") await toggleBlock();
                else {
                  await updateMembership({ cleared_at: new Date().toISOString() });
                  conv.reload();
                }
                setConfirm(null);
              }}
            >
              {confirm === "block" ? "Block" : "Clear"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ContactInfo({ chatName, otherId, avatar, username }: { chatName: string; otherId: string; avatar: string | null; username: string }) {
  const { data } = useQuery({
    queryKey: ["profile-public", otherId],
    queryFn: async () => (await supabase.from("profiles").select("bio, created_at").eq("id", otherId).maybeSingle()).data,
  });
  return (
    <div className="flex flex-col items-center pb-4 text-center">
      <UserAvatar path={avatar} name={chatName} seed={otherId} size={104} />
      <div className="mt-3 font-display text-xl font-semibold">{chatName}</div>
      <div className="text-sm text-muted-foreground">@{username}</div>
      {data?.bio && <p className="mt-3 max-w-xs text-sm">{data.bio}</p>}
    </div>
  );
}

function ReportSheet({ open, onOpenChange, reportedId, name, me, onBlock }: { open: boolean; onOpenChange: (v: boolean) => void; reportedId: string; name: string; me: string; onBlock: () => void }) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]!);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={`Report ${name}`} description="Reports are reviewed by the Hush team. Your messages are not shared automatically.">
      <div className="flex flex-wrap gap-2">
        {REPORT_REASONS.map((r) => (
          <button key={r} type="button" onClick={() => setReason(r)} className={cn("rounded-full px-3.5 py-2 text-sm font-semibold", reason === r ? "bg-primary text-primary-foreground" : "bg-muted")}>
            {r}
          </button>
        ))}
      </div>
      <Textarea className="mt-4" placeholder="Anything else? (optional)" maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
      <Button
        size="xl"
        variant="destructive"
        className="mt-4 w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const { error } = await supabase.from("user_reports").insert({ reporter_id: me, reported_id: reportedId, reason, details: details.trim() || null });
          setBusy(false);
          if (error) { toast.error(friendlyError(error)); return; }
          toast.success("Report sent");
          setDetails("");
          onOpenChange(false);
        }}
      >
        Send report
      </Button>
      <Button variant="ghost" className="mt-2 w-full" onClick={() => { onOpenChange(false); onBlock(); }}>
        Block instead
      </Button>
    </BottomSheet>
  );
}
