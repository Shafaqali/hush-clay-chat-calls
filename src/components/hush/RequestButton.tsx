import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { qk } from "@/lib/api";
import { friendlyError } from "@/lib/format";

export type Relation = "none" | "sent" | "received" | "contact";

export function RequestButton({
  userId,
  relation,
  requestId,
  conversationId,
  onChanged,
}: {
  userId: string;
  relation: Relation;
  requestId: string | null;
  conversationId: string | null;
  onChanged?: () => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: qk.requests });
    qc.invalidateQueries({ queryKey: qk.chats });
    onChanged?.();
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (relation === "contact" && conversationId) {
    return (
      <Button size="sm" variant="soft" className="rounded-full" onClick={() => navigate({ to: "/chat/$conversationId", params: { conversationId } })}>
        Message
      </Button>
    );
  }
  if (relation === "sent") {
    return (
      <Button
        size="sm"
        variant="outline"
        className="rounded-full"
        disabled={busy}
        onClick={() =>
          run(async () => {
            const { error } = await supabase.rpc("cancel_contact_request", { p_request: requestId! });
            if (error) throw error;
            toast("Request cancelled");
            refresh();
          })
        }
      >
        {busy ? <Loader2 className="animate-spin" /> : "Cancel request"}
      </Button>
    );
  }
  if (relation === "received") {
    return (
      <Button
        size="sm"
        className="rounded-full"
        disabled={busy}
        onClick={() =>
          run(async () => {
            const { data, error } = await supabase.rpc("respond_contact_request", { p_request: requestId!, p_accept: true });
            if (error) throw error;
            refresh();
            if (data) navigate({ to: "/chat/$conversationId", params: { conversationId: data } });
          })
        }
      >
        {busy ? <Loader2 className="animate-spin" /> : "Accept"}
      </Button>
    );
  }
  return (
    <Button
      size="sm"
      className="rounded-full"
      disabled={busy}
      onClick={() =>
        run(async () => {
          const { data, error } = await supabase.rpc("send_contact_request", { p_receiver: userId });
          if (error) throw error;
          const res = data as { status: string; conversation_id?: string };
          refresh();
          if (res.status === "sent") toast.success("Chat request sent");
          else if (res.conversation_id) {
            toast.success("You're now connected");
            navigate({ to: "/chat/$conversationId", params: { conversationId: res.conversation_id } });
          }
        })
      }
    >
      {busy ? <Loader2 className="animate-spin" /> : "Send request"}
    </Button>
  );
}
