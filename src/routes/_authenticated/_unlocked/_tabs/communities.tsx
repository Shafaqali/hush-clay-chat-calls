import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Inbox, UserSearch, Users } from "lucide-react";
import { chatsQuery, requestsQuery } from "@/lib/api";
import { ScreenHeader, EmptyState } from "@/components/hush/ScreenHeader";
import { ConnectedList } from "@/components/hush/ConnectedList";

export const Route = createFileRoute("/_authenticated/_unlocked/_tabs/communities")({
  head: () => ({ meta: [{ title: "Communities — Hush" }, { name: "description", content: "Your connections" }, { property: "og:title", content: "Communities — Hush" }, { property: "og:description", content: "Your connections" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: Communities,
});

function Communities() {
  const { user } = Route.useRouteContext();
  const reqs = useQuery(requestsQuery(user.id));
  const chats = useQuery(chatsQuery());
  const incoming = (reqs.data ?? []).filter((r) => r.status === "pending" && r.receiver_id === user.id).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScreenHeader title="Communities" subtitle="Your private circle" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="py-2">
          <Link to="/requests" className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/60">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Inbox className="h-5 w-5" />
            </span>
            <span className="flex-1 font-semibold">Chat requests</span>
            {incoming > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">{incoming}</span>}
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </Link>
          <Link to="/new-chat" className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/60">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-primary">
              <UserSearch className="h-5 w-5" />
            </span>
            <span className="flex-1 font-semibold">Find people</span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </Link>
        </div>
        <h2 className="px-5 pb-1 pt-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Connections</h2>
        {(chats.data ?? []).length ? (
          <ConnectedList />
        ) : (
          <EmptyState icon={<Users className="h-7 w-7" />} title="Your circle is empty" body="People who accept your chat requests appear here. Group communities aren't available yet." />
        )}
      </div>
    </div>
  );
}
