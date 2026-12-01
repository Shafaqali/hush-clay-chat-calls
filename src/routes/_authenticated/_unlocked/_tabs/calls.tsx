import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Loader2, Phone, PhoneMissed, Video } from "lucide-react";
import { toast } from "sonner";
import { callsQuery } from "@/lib/api";
import { startCall } from "@/lib/call";
import { callDurationMs, clock, describeCall } from "@/lib/call-format";
import { dayLabel, friendlyError } from "@/lib/format";
import { ScreenHeader, EmptyState } from "@/components/hush/ScreenHeader";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_unlocked/_tabs/calls")({
  head: () => ({ meta: [{ title: "Calls — Hush" }, { name: "description", content: "Voice and video calls" }, { property: "og:title", content: "Calls — Hush" }, { property: "og:description", content: "Voice and video calls" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: Calls,
});

function time(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function Calls() {
  const { user } = Route.useRouteContext();
  const calls = useQuery(callsQuery(user.id));

  const callBack = (conversationId: string, type: "voice" | "video", peer: { id: string; name: string; avatar: string | null }) =>
    startCall(conversationId, type, peer).catch((e) => toast.error(friendlyError(e)));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScreenHeader title="Calls" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {calls.isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : !calls.data?.length ? (
          <EmptyState
            icon={<Phone className="h-7 w-7" />}
            title="No calls yet"
            body="Open a chat and tap the phone or camera button at the top to call."
          />
        ) : (
          <ul>
            {calls.data.map((c) => {
              const d = describeCall(c, user.id);
              const name = c.peer?.display_name ?? "Unknown";
              const peer = { id: c.peer?.id ?? "", name, avatar: c.peer?.avatar_url ?? null };
              const ms = callDurationMs(c);
              const Dir = d.missed ? PhoneMissed : d.outgoing ? ArrowUpRight : ArrowDownLeft;
              return (
                <li key={c.id} className="flex items-center gap-3 border-b border-border/50 px-4 py-3">
                  <UserAvatar path={c.peer?.avatar_url} name={name} seed={c.peer?.id} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className={cn("truncate font-semibold", d.missed && "text-destructive")}>{name}</div>
                    <div className="flex items-center gap-1 text-sm text-muted-foreground">
                      <Dir className={cn("h-4 w-4 shrink-0", d.missed ? "text-destructive" : d.outgoing ? "text-primary" : "text-primary")} />
                      <span className="truncate">
                        {d.label} · {dayLabel(c.created_at)}, {time(c.created_at)}
                        {ms > 0 && ` · ${clock(ms)}`}
                      </span>
                    </div>
                  </div>
                  {c.peer && (
                    <button
                      type="button"
                      aria-label={`${c.call_type === "video" ? "Video" : "Voice"} call ${name}`}
                      onClick={() => callBack(c.conversation_id, c.call_type as "voice" | "video", peer)}
                      className="flex h-10 w-10 items-center justify-center rounded-full text-primary hover:bg-muted"
                    >
                      {c.call_type === "video" ? <Video className="h-5 w-5" /> : <Phone className="h-5 w-5" />}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
