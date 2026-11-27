import { memo, useRef, useState } from "react";
import { Ban, Download, FileText, Forward, ImageOff, Play, Reply, RotateCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSignedUrl, type Reaction } from "@/lib/api";
import { bubbleTime, duration, fileSize } from "@/lib/format";
import { useLongPress } from "@/hooks/use-long-press";
import { Ticks, tickFor, type TickState } from "@/components/hush/Ticks";
import type { UIMessage } from "@/hooks/use-conversation";
import { cn } from "@/lib/utils";

type Props = {
  m: UIMessage;
  mine: boolean;
  reply: UIMessage | null | undefined;
  replyAuthor: string;
  reactions: Reaction[];
  otherDelivered: string | null;
  otherSeen: string | null;
  autoDownload: boolean;
  highlighted: boolean;
  textClass: string;
  onActions: (m: UIMessage) => void;
  onReply?: ((m: UIMessage) => void) | undefined;
  onRetry: (m: UIMessage) => void;
  onOpenImage: (url: string) => void;
  onJump: (id: string) => void;
};

function Media({ m, autoDownload, onOpenImage }: { m: UIMessage; autoDownload: boolean; onOpenImage: (u: string) => void }) {
  const [requested, setRequested] = useState(false);
  const enabled = autoDownload || requested || m.message_type === "file";
  const { data: signed, isError } = useSignedUrl("chat-media", m._localUrl ? null : m.attachment_path, enabled && m.message_type !== "file");
  const url = m._localUrl ?? signed;

  if (m.message_type === "file") {
    const download = async () => {
      if (!m.attachment_path) return;
      const { data } = await supabase.storage.from("chat-media").createSignedUrl(m.attachment_path, 300, { download: m.attachment_name ?? true });
      if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
    };
    return (
      <button type="button" onClick={download} className="flex w-60 max-w-full items-center gap-3 rounded-xl bg-foreground/5 p-2.5 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <FileText className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{m.attachment_name ?? "Document"}</span>
          <span className="block text-xs opacity-70">{fileSize(m.attachment_size)}</span>
        </span>
        {!m._status && <Download className="h-4 w-4 opacity-70" />}
      </button>
    );
  }

  if (!url) {
    return (
      <button
        type="button"
        onClick={() => setRequested(true)}
        className="flex h-40 w-60 max-w-full flex-col items-center justify-center gap-2 rounded-xl bg-foreground/5 text-sm"
      >
        {isError ? <ImageOff className="h-6 w-6 opacity-60" /> : <Download className="h-6 w-6 opacity-70" />}
        {isError ? "Unavailable" : enabled ? "Loading…" : `Tap to load · ${fileSize(m.attachment_size)}`}
      </button>
    );
  }

  if (m.message_type === "image") {
    return (
      <button type="button" onClick={() => onOpenImage(url)} className="block overflow-hidden rounded-xl">
        <img src={url} alt={m.attachment_name ?? "Photo"} className="max-h-72 w-auto max-w-full object-cover" loading="lazy" />
      </button>
    );
  }
  if (m.message_type === "video") {
    return <video src={url} controls playsInline preload="metadata" className="max-h-72 max-w-full rounded-xl bg-foreground/10" />;
  }
  return (
    <div className="flex w-64 max-w-full items-center gap-2">
      <Play className="h-4 w-4 shrink-0 opacity-60" />
      <audio src={url} controls preload="metadata" className="h-9 min-w-0 flex-1" />
      <span className="text-xs opacity-70">{duration(m.duration_ms)}</span>
    </div>
  );
}

const SWIPE_TRIGGER = 64;
const SWIPE_MAX = 88;

/** Swipe a message to the right to reply to it (like WhatsApp). */
function useSwipeToReply(onReply: (() => void) | null, cancelLongPress: () => void) {
  const [offset, setOffset] = useState(0);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const mode = useRef<"none" | "swipe" | "scroll">("none");
  const fired = useRef(false);

  const reset = () => {
    start.current = null;
    mode.current = "none";
    fired.current = false;
    setOffset(0);
  };

  const handlers = onReply
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          mode.current = "none";
          fired.current = false;
        },
        onPointerMove: (e: React.PointerEvent) => {
          const s = start.current;
          if (!s || s.id !== e.pointerId) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (mode.current === "none") {
            if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) mode.current = "scroll";
            else if (dx > 12 && dx > Math.abs(dy) * 1.5) {
              mode.current = "swipe";
              cancelLongPress();
              (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            }
          }
          if (mode.current !== "swipe") return;
          e.preventDefault();
          window.getSelection()?.removeAllRanges();
          const next = Math.max(0, Math.min(SWIPE_MAX, dx * 0.75));
          if (next >= SWIPE_TRIGGER && !fired.current) {
            fired.current = true;
            navigator.vibrate?.(15);
          } else if (next < SWIPE_TRIGGER) fired.current = false;
          setOffset(next);
        },
        onPointerUp: () => {
          const go = mode.current === "swipe" && fired.current;
          reset();
          if (go) onReply();
        },
        onPointerCancel: reset,
      }
    : {};
  return { offset, handlers };
}

export const MessageBubble = memo(function MessageBubble({
  m,
  mine,
  reply,
  replyAuthor,
  reactions,
  otherDelivered,
  otherSeen,
  autoDownload,
  highlighted,
  textClass,
  onActions,
  onReply,
  onRetry,
  onOpenImage,
  onJump,
}: Props) {
  const lp = useLongPress(() => onActions(m), 450);
  const deleted = !!m.deleted_at;
  const swipe = useSwipeToReply(!deleted && !m._status && onReply ? () => onReply(m) : null, lp.onPointerCancel);
  const state: TickState = m._status ?? tickFor(m.created_at, otherDelivered, otherSeen);
  const grouped = Object.entries(
    reactions.reduce<Record<string, number>>((acc, r) => ((acc[r.emoji] = (acc[r.emoji] ?? 0) + 1), acc), {}),
  );
  const hasMedia = !deleted && m.message_type !== "text";

  return (
    <div
      id={`m-${m.id}`}
      {...swipe.handlers}
      className={cn("relative flex touch-pan-y px-4", mine ? "justify-end" : "justify-start", grouped.length ? "mb-5" : "mb-2")}
    >
      {swipe.offset > 0 && (
        <span
          aria-hidden
          className={cn(
            "absolute left-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 text-primary shadow-soft transition-transform",
            swipe.offset >= SWIPE_TRIGGER ? "scale-110" : "scale-75 opacity-70",
          )}
        >
          <Reply className="h-4 w-4" />
        </span>
      )}
      <div
        {...lp}
        style={swipe.offset ? { transform: `translateX(${swipe.offset}px)`, transition: "none" } : undefined}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!deleted) onActions(m);
        }}
        onDoubleClick={() => !deleted && onActions(m)}
        className={cn(
          "relative min-w-0 max-w-[82%] select-text rounded-[22px] px-4 pb-2.5 pt-3 shadow-[var(--shadow-clay-sm)] transition-[box-shadow,transform] animate-pop-in",
          mine ? "rounded-br-lg bg-bubble-out text-bubble-out-foreground" : "rounded-bl-lg bg-bubble-in text-bubble-in-foreground",
          highlighted && "ring-2 ring-primary",
        )}
      >
        {m.forwarded && !deleted && (
          <div className="mb-0.5 flex items-center gap-1 text-[11px] italic opacity-70">
            <Forward className="h-3 w-3" /> Forwarded
          </div>
        )}
        {reply && !deleted && (
          <button
            type="button"
            onClick={() => onJump(reply.id)}
            className="mb-1 block w-full rounded-lg border-l-4 border-primary bg-foreground/5 px-2 py-1 text-left"
          >
            <span className="block text-xs font-semibold text-primary">{replyAuthor}</span>
            <span className="line-clamp-2 text-xs opacity-80">
              {reply.deleted_at ? "Deleted message" : reply.content ?? (reply.message_type === "audio" ? "Voice message" : reply.attachment_name ?? "Attachment")}
            </span>
          </button>
        )}
        {hasMedia && (
          <div className="mb-1">
            <Media m={m} autoDownload={autoDownload} onOpenImage={onOpenImage} />
          </div>
        )}
        <div className={cn("whitespace-pre-wrap break-words", textClass, deleted && "italic opacity-70")}>
          {deleted ? (
            <span className="inline-flex items-center gap-1.5">
              <Ban className="h-3.5 w-3.5" /> This message was deleted
            </span>
          ) : (
            m.content
          )}
          <span className="float-right ml-2 mt-1.5 flex select-none items-center gap-1 text-[11px] leading-none opacity-70">
            {m.edited_at && !deleted && <span>edited</span>}
            {bubbleTime(m.created_at)}
            {mine && !deleted && <Ticks state={state} className="h-[15px] w-[15px]" />}
          </span>
        </div>
        {m._status === "failed" && (
          <button type="button" onClick={() => onRetry(m)} className="mt-1 flex items-center gap-1 text-xs font-semibold text-destructive">
            <RotateCw className="h-3 w-3" /> Not sent — tap to retry
          </button>
        )}
        {grouped.length > 0 && (
          <button
            type="button"
            onClick={() => onActions(m)}
            className={cn("absolute -bottom-3.5 flex items-center gap-0.5 rounded-full border border-border bg-popover px-1.5 py-0.5 text-xs shadow-soft", mine ? "right-2" : "left-2")}
          >
            {grouped.map(([e, n]) => (
              <span key={e}>
                {e}
                {n > 1 && <span className="ml-0.5 text-[10px] text-muted-foreground">{n}</span>}
              </span>
            ))}
          </button>
        )}
      </div>
    </div>
  );
});
