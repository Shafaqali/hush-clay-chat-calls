import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { format } from "date-fns";
import { Ban, Inbox, Loader2, Send, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { chatsQuery, qk, requestsQuery, type RequestWithProfile } from "@/lib/api";
import { friendlyError } from "@/lib/format";
import { ConnectedList } from "@/components/hush/ConnectedList";
import { ScreenHeader, EmptyState, ListSkeleton } from "@/components/hush/ScreenHeader";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_unlocked/requests")({
  head: () => ({ meta: [{ title: "Chat requests — Hush" }, { name: "description", content: "Received, sent and accepted chat requests" }, { property: "og:title", content: "Chat requests — Hush" }, { property: "og:description", content: "Received, sent and accepted chat requests" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: Requests,
});

function Requests() {
  const { user } = Route.useRouteContext();
  const [tab, setTab] = useState<"received" | "sent" | "connected">("received");
  const reqs = useQuery(requestsQuery(user.id));
  const chats = useQuery(chatsQuery());
  const received = (reqs.data ?? []).filter((r) => r.status === "pending" && r.receiver_id === user.id);
  const sent = (reqs.data ?? []).filter((r) => r.status === "pending" && r.sender_id === user.id);
  const connected = chats.data ?? [];

  return (
    <div className="app-frame">
      <ScreenHeader title="Chat requests" back />
      <div className="grid grid-cols-3 gap-1 border-b border-border/60 px-2" role="tablist">
        {[
          { k: "received" as const, l: "Received", n: received.length },
          { k: "sent" as const, l: "Sent", n: sent.length },
          { k: "connected" as const, l: "Accepted", n: connected.length },
        ].map((t) => (
          <button
            key={t.k}
            role="tab"
            aria-selected={tab === t.k}
            type="button"
            onClick={() => setTab(t.k)}
            className={cn("relative py-3 text-sm font-semibold", tab === t.k ? "text-primary" : "text-muted-foreground")}
          >
            {t.l} {t.n > 0 && <span className="ml-0.5 text-xs">({t.n})</span>}
            {tab === t.k && <span className="absolute inset-x-6 bottom-0 h-0.5 rounded-full bg-primary" />}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {reqs.isLoading ? (
          <ListSkeleton rows={4} />
        ) : tab === "received" ? (
          received.length ? (
            <ul>{received.map((r) => <ReceivedRow key={r.id} r={r} />)}</ul>
          ) : (
            <EmptyState icon={<Inbox className="h-7 w-7" />} title="No new requests" body="When someone wants to chat with you, their request shows up here." />
          )
        ) : tab === "sent" ? (
          sent.length ? (
            <ul>{sent.map((r) => <SentRow key={r.id} r={r} />)}</ul>
          ) : (
            <EmptyState icon={<Send className="h-7 w-7" />} title="No pending requests" body="Requests you send wait here until they're accepted." />
          )
        ) : connected.length ? (
          <ConnectedList />
        ) : (
          <EmptyState icon={<Users className="h-7 w-7" />} title="No connections yet" body="Accepted requests become private chats." />
        )}
      </div>
    </div>
  );
}

function Row({ r, children }: { r: RequestWithProfile; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b border-border/50 px-4 py-3">
      <UserAvatar path={r.other?.avatar_url} name={r.other?.display_name ?? "?"} seed={r.other?.id} size={48} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{r.other?.display_name ?? "Unknown user"}</div>
        <div className="truncate text-sm text-muted-foreground">
          @{r.other?.username} · {format(new Date(r.created_at), "d MMM")}
        </div>
      </div>
      {children}
    </li>
  );
}

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: qk.requests });
    qc.invalidateQueries({ queryKey: qk.chats });
    qc.invalidateQueries({ queryKey: qk.notifications });
  };
}

function ReceivedRow({ r }: { r: RequestWithProfile }) {
  const navigate = useNavigate();
  const refresh = useRefresh();
  const [busy, setBusy] = useState<null | "accept" | "decline" | "block">(null);
  const act = async (kind: "accept" | "decline" | "block") => {
    setBusy(kind);
    try {
      if (kind === "block") {
        const { error } = await supabase.rpc("block_user", { p_user: r.sender_id });
        if (error) throw error;
        toast("User blocked");
      } else {
        const { data, error } = await supabase.rpc("respond_contact_request", { p_request: r.id, p_accept: kind === "accept" });
        if (error) throw error;
        if (kind === "accept" && data) {
          refresh();
          navigate({ to: "/chat/$conversationId", params: { conversationId: data } });
          return;
        }
        toast("Request declined");
      }
      refresh();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Row r={r}>
      <div className="flex items-center gap-1.5">
        <Button size="sm" className="rounded-full" disabled={!!busy} onClick={() => act("accept")}>
          {busy === "accept" ? <Loader2 className="animate-spin" /> : "Accept"}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" disabled={!!busy} onClick={() => act("decline")}>
          {busy === "decline" ? <Loader2 className="animate-spin" /> : "Decline"}
        </Button>
        <Button size="icon" variant="ghost" className="rounded-full text-destructive" aria-label="Block user" disabled={!!busy} onClick={() => act("block")}>
          <Ban />
        </Button>
      </div>
    </Row>
  );
}

function SentRow({ r }: { r: RequestWithProfile }) {
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  return (
    <Row r={r}>
      <span className="mr-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Pending</span>
      <Button
        size="sm"
        variant="outline"
        className="rounded-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const { error } = await supabase.rpc("cancel_contact_request", { p_request: r.id });
          setBusy(false);
          if (error) { toast.error(friendlyError(error)); return; }
          toast("Request cancelled");
          refresh();
        }}
      >
        {busy ? <Loader2 className="animate-spin" /> : "Cancel"}
      </Button>
    </Row>
  );
}

