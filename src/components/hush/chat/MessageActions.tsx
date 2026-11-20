import { Copy, Forward, Pencil, Reply, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/hush/BottomSheet";
import { QUICK_REACTIONS } from "./emoji";
import type { UIMessage } from "@/hooks/use-conversation";
import type { Reaction } from "@/lib/api";
import { cn } from "@/lib/utils";

export function MessageActions({
  m,
  me,
  canSend,
  reactions,
  onClose,
  onReact,
  onReply,
  onForward,
  onEdit,
  onDelete,
}: {
  m: UIMessage | null;
  me: string;
  canSend: boolean;
  reactions: Reaction[];
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onForward: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const mine = m?.sender_id === me;
  const myReaction = reactions.find((r) => r.message_id === m?.id && r.user_id === me)?.emoji;
  const sent = m && !m._status;
  const rows = m
    ? [
        canSend && sent && { label: "Reply", Icon: Reply, run: onReply },
        m.content && {
          label: "Copy",
          Icon: Copy,
          run: async () => {
            try {
              await navigator.clipboard.writeText(m.content ?? "");
              toast("Copied");
            } catch {
              toast.error("Couldn't copy");
            }
            onClose();
          },
        },
        sent && { label: "Forward", Icon: Forward, run: onForward },
        mine && sent && m.message_type === "text" && canSend && { label: "Edit", Icon: Pencil, run: onEdit },
        mine && { label: m._status === "failed" ? "Discard" : "Delete for everyone", Icon: Trash2, run: onDelete, danger: true },
      ].filter(Boolean) as { label: string; Icon: typeof Copy; run: () => void; danger?: boolean }[]
    : [];
  const who = reactions.filter((r) => r.message_id === m?.id);

  return (
    <BottomSheet open={!!m} onOpenChange={(v) => !v && onClose()} title="Message">
      {sent && canSend && (
        <div className="mb-3 flex justify-between rounded-2xl bg-muted p-2">
          {QUICK_REACTIONS.map((e) => (
            <button
              key={e}
              type="button"
              aria-label={`React ${e}`}
              onClick={() => onReact(e)}
              className={cn("flex h-11 w-11 items-center justify-center rounded-full text-2xl transition active:scale-90", myReaction === e && "bg-primary-soft ring-2 ring-primary")}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      {who.length > 0 && (
        <p className="mb-2 px-1 text-xs text-muted-foreground">
          Reactions: {who.map((r) => `${r.emoji}${r.user_id === me ? " (you)" : ""}`).join("  ")}
        </p>
      )}
      <div className="space-y-1">
        {rows.map((r) => (
          <button key={r.label} type="button" onClick={r.run} className={cn("flex w-full items-center gap-4 rounded-xl px-3 py-3.5 text-left font-medium hover:bg-muted", r.danger && "text-destructive")}>
            <r.Icon className="h-5 w-5" /> {r.label}
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}
