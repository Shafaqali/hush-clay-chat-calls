import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CheckCheck, UserCheck, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { notificationsQuery, qk, type NotificationRow } from "@/lib/api";
import { chatTime } from "@/lib/format";
import { ScreenHeader, EmptyState, IconButton, ListSkeleton } from "@/components/hush/ScreenHeader";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_unlocked/_tabs/updates")({
  head: () => ({ meta: [{ title: "Updates — Hush" }, { name: "description", content: "Your activity" }, { property: "og:title", content: "Updates — Hush" }, { property: "og:description", content: "Your activity" }, { name: "robots", content: "noindex" }] }),
  component: Updates,
});

function Updates() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery(notificationsQuery());
  const unread = (data ?? []).filter((n) => !n.is_read);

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
        subtitle="Requests and activity"
        right={
          <IconButton label="Mark all as read" onClick={markAll}>
            <CheckCheck className="h-5 w-5" />
          </IconButton>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <ListSkeleton rows={4} />
        ) : !data?.length ? (
          <EmptyState icon={<BellRing className="h-7 w-7" />} title="All quiet" body="Chat requests and accepted connections will show up here." />
        ) : (
          <ul>
            {data.map((n) => {
              const Icon = n.type === "contact_request" ? UserPlus : UserCheck;
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => open(n)} className={cn("flex w-full items-start gap-3 border-b border-border/50 px-4 py-3.5 text-left hover:bg-muted/60", !n.is_read && "bg-primary-soft/40")}>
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
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
