import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/hush/BottomSheet";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { chatsQuery } from "@/lib/api";
import { forwardMessage, type UIMessage } from "@/hooks/use-conversation";
import { friendlyError } from "@/lib/format";

export function ForwardSheet({ m, onClose }: { m: UIMessage | null; onClose: () => void }) {
  const chats = useQuery(chatsQuery());
  const [busy, setBusy] = useState<string | null>(null);
  const targets = (chats.data ?? []).filter((c) => !c.i_blocked && !c.blocked_me);
  return (
    <BottomSheet open={!!m} onOpenChange={(v) => !v && onClose()} title="Forward to…">
      {targets.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No chats to forward to.</p>
      ) : (
        <ul>
          {targets.map((c) => (
            <li key={c.conversation_id}>
              <button
                type="button"
                disabled={!!busy}
                onClick={async () => {
                  if (!m) return;
                  setBusy(c.conversation_id);
                  try {
                    await forwardMessage(m, c.conversation_id);
                    toast.success(`Forwarded to ${c.other_display_name}`);
                    onClose();
                  } catch (e) {
                    toast.error(friendlyError(e));
                  } finally {
                    setBusy(null);
                  }
                }}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-muted"
              >
                <UserAvatar path={c.other_avatar_url} name={c.other_display_name} seed={c.other_id} size={42} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{c.other_display_name}</div>
                  <div className="truncate text-xs text-muted-foreground">@{c.other_username}</div>
                </div>
                {busy === c.conversation_id && <Loader2 className="h-4 w-4 animate-spin" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );
}
