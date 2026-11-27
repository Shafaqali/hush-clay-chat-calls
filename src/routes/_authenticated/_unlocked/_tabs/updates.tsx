import { Button } from "@/components/ui/button";
import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CheckCheck, Plus, UserCheck, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { notificationsQuery, profileQuery, qk, type NotificationRow } from "@/lib/api";
import { chatTime } from "@/lib/format";
import { statusesQuery, type StatusGroup } from "@/lib/status";
import { ScreenHeader, EmptyState, IconButton, ListSkeleton } from "@/components/hush/ScreenHeader";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { StatusViewer } from "@/components/hush/status/StatusViewer";
import { AddStatusSheet } from "@/components/hush/status/AddStatusSheet";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_unlocked/_tabs/updates")({
  head: () => ({ meta: [{ title: "Updates — Hush" }, { name: "description", content: "Statuses and activity" }, { property: "og:title", content: "Updates — Hush" }, { property: "og:description", content: "Statuses and activity" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: Updates,
});

function StatusRing({ group, onOpen }: { group: StatusGroup; onOpen: () => void }) {
  const hasUnviewed = group.items.some((s) => !group.viewed.has(s.id));
  return (
    <Button variant="ghost" type="button" onClick={onOpen} className="squish flex h-auto w-16 shrink-0 flex-col items-center gap-1.5 whitespace-normal p-0">
      <span
        className={cn(
          "rounded-full p-[3px]",
          hasUnviewed ? "bg-primary" : "bg-muted-foreground/30",
        )}
      >
        <span className="block rounded-full border-2 border-background">
          <UserAvatar path={group.owner.avatar_url} name={group.owner.display_name} size={56} />
        </span>
      </span>
      <span className="w-full truncate text-center text-[11px] font-medium text-foreground">{group.owner.display_name}</span>
    </Button>
  );
}

function Updates() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = Route.useRouteContext();
  const { data: notes, isLoading: notesLoading } = useQuery(notificationsQuery());
  const { data: groups, isLoading: statusLoading } = useQuery(statusesQuery(user.id));
  const { data: profile } = useQuery(profileQuery(user.id));
  const [viewerGroups, setViewerGroups] = useState<StatusGroup[]>([]);
  const startViewing = (i: number) => { setViewerGroups(groups ?? []); setViewing(i); };
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);

  const unread = (notes ?? []).filter((n) => !n.is_read);
  const myGroup = (groups ?? []).find((g) => g.owner.id === user.id);
  const contactGroups = (groups ?? []).filter((g) => g.owner.id !== user.id);

  const markAll = async () => {
    if (!unread.length) return;
    await supabase.from("user_notifications").update({ is_read: true }).in("id", unread.map((n) => n.id));
    qc.invalidateQueries({ queryKey: qk.notifications });
  };

  const open = async (n: NotificationRow) => {
    if (!n.is_read) {
      await supabase.from("user_notifications").update({ is_read: true }).eq("id", n.id);
      qc.invalidateQueries({ queryKey: qk.notifications });
    }
    if (n.related_conversation_id) navigate({ to: "/chat/$conversationId", params: { conversationId: n.related_conversation_id } });
    else if (n.type === "contact_request") navigate({ to: "/requests" });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScreenHeader
        title="Updates"
        subtitle="Statuses and activity"
        right={
          <>
            <IconButton label="Add status" onClick={() => setAdding(true)}>
              <Plus className="h-5 w-5" />
            </IconButton>
            <IconButton label="Mark all as read" onClick={markAll}>
              <CheckCheck className="h-5 w-5" />
            </IconButton>
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Status section */}
        <section aria-label="Statuses" className="border-b border-border/50 py-4">
          <div className="flex gap-4 overflow-x-auto px-4">
            {/* My status */}
            <Button variant="ghost" type="button" onClick={() => (myGroup ? startViewing(0) : setAdding(true))} className="squish flex h-auto w-16 shrink-0 flex-col items-center gap-1.5 whitespace-normal p-0">
              <span className="relative">
                <span className={cn("block rounded-full p-[3px]", myGroup ? "bg-primary" : "bg-muted-foreground/20")}>
                  <span className="block rounded-full border-2 border-background">
                    <UserAvatar path={profile?.avatar_url ?? null} name={profile?.display_name ?? "Me"} size={56} />
                  </span>
                </span>
                <span className="clay-primary absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full text-primary-foreground ring-2 ring-background">
                  <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
              </span>
              <span className="w-full truncate text-center text-[11px] font-medium text-foreground">My status</span>
            </Button>

            {statusLoading
              ? Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex w-16 shrink-0 flex-col items-center gap-1.5">
                    <div className="h-[62px] w-[62px] animate-pulse rounded-full bg-muted" />
                    <div className="h-2.5 w-12 animate-pulse rounded bg-muted" />
                  </div>
                ))
              : contactGroups.map((g) => (
                  <StatusRing key={g.owner.id} group={g} onOpen={() => startViewing((groups ?? []).indexOf(g))} />
                ))}
          </div>
          {!statusLoading && !contactGroups.length && (
            <p className="px-4 pt-3 text-xs text-muted-foreground">
              No statuses yet — when your accepted contacts share one, it appears here for 24 hours.
            </p>
          )}
        </section>

        {/* Activity section */}
        <section aria-label="Activity">
          <h2 className="px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Activity</h2>
          {notesLoading ? (
            <ListSkeleton rows={4} />
          ) : !notes?.length ? (
            <EmptyState icon={<BellRing className="h-7 w-7" />} title="All quiet" body="Chat requests and accepted connections will show up here." />
          ) : (
            <ul>
              {notes.map((n) => {
                const Icon = n.type === "contact_request" ? UserPlus : UserCheck;
                return (
                  <li key={n.id}>
                    <Button variant="ghost" type="button" onClick={() => open(n)} className={cn("flex h-auto w-full items-start gap-3 rounded-none whitespace-normal border-b border-border/50 px-4 py-3.5 text-left hover:bg-muted/60", !n.is_read && "bg-primary-soft/40")}>
                      <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="flex-1 truncate font-semibold">{n.title}</span>
                          <span className="text-xs text-muted-foreground">{chatTime(n.created_at)}</span>
                        </div>
                        {n.body && <p className="text-sm text-muted-foreground">{n.body}</p>}
                      </div>
                      {!n.is_read && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <AddStatusSheet open={adding} onOpenChange={setAdding} me={user.id} />
      {viewing !== null && viewerGroups.length ? (
        <StatusViewer groups={viewerGroups} groupIndex={viewing} me={user.id} onClose={() => setViewing(null)} onGroupChange={setViewing} />
      ) : null}
    </div>
  );
}
