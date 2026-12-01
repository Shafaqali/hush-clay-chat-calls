import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AtSign, ChevronRight, Inbox, Search, UserSearch } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { requestsQuery } from "@/lib/api";
import { normalizeUsername } from "@/lib/validation";
import { ScreenHeader, EmptyState, ListSkeleton } from "@/components/hush/ScreenHeader";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { RequestButton, type Relation } from "@/components/hush/RequestButton";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_unlocked/new-chat")({
  head: () => ({ meta: [{ title: "New chat — Hush" }, { name: "description", content: "Find people by username" }, { property: "og:title", content: "New chat — Hush" }, { property: "og:description", content: "Find people by username" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: NewChat,
});

function NewChat() {
  const { user } = Route.useRouteContext();
  const [q, setQ] = useState("");
  const [exact, setExact] = useState(false);
  const [debounced, setDebounced] = useState("");
  const reqs = useQuery(requestsQuery(user.id));
  const incoming = (reqs.data ?? []).filter((r) => r.status === "pending" && r.receiver_id === user.id).length;
  const outgoing = (reqs.data ?? []).filter((r) => r.status === "pending" && r.sender_id === user.id).length;

  useEffect(() => {
    const t = setTimeout(() => setDebounced(normalizeUsername(q)), 250);
    return () => clearTimeout(t);
  }, [q]);

  const search = useQuery({
    queryKey: ["search-users", debounced, exact],
    enabled: debounced.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("search_users", { p_query: debounced, p_exact: exact });
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <div className="app-frame">
      <ScreenHeader title="New chat" subtitle="Find people by their username" back />
      <div className="px-4 pt-3">
        <label className="flex h-12 items-center gap-2 rounded-2xl bg-muted px-4 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
          <AtSign className="h-4 w-4" />
          <input
            autoFocus
            autoCapitalize="none"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="username"
            className="flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
            aria-label="Search by username"
          />
          <Search className="h-4 w-4" />
        </label>
        <div className="mt-2.5 flex gap-2">
          {[
            { v: false, l: "Starts with" },
            { v: true, l: "Exact username" },
          ].map((o) => (
            <button
              key={o.l}
              type="button"
              onClick={() => setExact(o.v)}
              className={cn("rounded-full px-3.5 py-1.5 text-xs font-semibold", exact === o.v ? "bg-primary-soft text-accent-foreground" : "bg-muted text-muted-foreground")}
            >
              {o.l}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {debounced.length < 2 ? (
          <div className="pt-2">
            <Link to="/requests" className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/60">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Inbox className="h-5 w-5" />
              </span>
              <div className="flex-1">
                <div className="font-semibold">Chat requests</div>
                <div className="text-sm text-muted-foreground">
                  {incoming} received · {outgoing} pending
                </div>
              </div>
              {incoming > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">{incoming}</span>}
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
            <EmptyState icon={<UserSearch className="h-7 w-7" />} title="Search by username" body="Type at least 2 characters. Emails are never searchable, and people you've blocked won't appear." />
          </div>
        ) : search.isLoading ? (
          <ListSkeleton rows={3} />
        ) : search.error ? (
          <p className="px-6 py-10 text-center text-sm text-destructive">Search failed. Check your connection.</p>
        ) : (search.data ?? []).length === 0 ? (
          <EmptyState icon={<UserSearch className="h-7 w-7" />} title={`No one found for “${debounced}”`} body="Check the spelling, or try the exact username." />
        ) : (
          <ul>
            {search.data!.map((u) => (
              <li key={u.id} className="flex items-center gap-3 px-4 py-2.5">
                <UserAvatar path={u.avatar_url} name={u.display_name} seed={u.id} size={48} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{u.display_name}</div>
                  <div className="truncate text-sm text-muted-foreground">@{u.username}</div>
                </div>
                <RequestButton userId={u.id} relation={u.relation as Relation} requestId={u.request_id} conversationId={u.conversation_id} onChanged={() => search.refetch()} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
