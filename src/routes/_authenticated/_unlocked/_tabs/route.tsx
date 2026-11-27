import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CircleDashed, MessageCircle, Phone, Users } from "lucide-react";
import { chatsQuery, notificationsQuery, requestsQuery } from "@/lib/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_unlocked/_tabs")({
  component: TabsLayout,
});

function TabsLayout() {
  const { user } = Route.useRouteContext();
  const chats = useQuery(chatsQuery());
  const notes = useQuery(notificationsQuery());
  const reqs = useQuery(requestsQuery(user.id));

  const unreadChats = (chats.data ?? []).filter((c) => c.unread_count > 0 && !c.archived && !c.muted).length;
  const unreadNotes = (notes.data ?? []).filter((n) => !n.is_read).length;
  const incoming = (reqs.data ?? []).filter((r) => r.status === "pending" && r.receiver_id === user.id).length;

  const tabs = [
    { to: "/chats", label: "Chats", Icon: MessageCircle, badge: unreadChats },
    { to: "/updates", label: "Updates", Icon: CircleDashed, badge: unreadNotes },
    { to: "/communities", label: "Communities", Icon: Users, badge: incoming },
    { to: "/calls", label: "Calls", Icon: Phone, badge: 0 },
  ] as const;

  return (
    <div className="app-frame">
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
      <nav className="clay mx-4 mb-3 grid shrink-0 grid-cols-4 rounded-[26px] border border-border/50 px-1.5 py-1 pb-safe" aria-label="Main">
        {tabs.map(({ to, label, Icon, badge }) => (
          <Link key={to} to={to} className="squish group flex min-w-0 flex-col items-center gap-1 py-2 text-[11px] font-medium text-muted-foreground" activeProps={{ className: "is-active text-primary" }}>
            {({ isActive }) => (
              <>
                <span className={cn("relative flex h-9 w-14 items-center justify-center rounded-full transition-colors", isActive && "bg-primary-soft text-primary")}>
                  <Icon className="h-[22px] w-[22px]" strokeWidth={isActive ? 2.4 : 2} />
                  {badge > 0 && (
                    <span className="clay-primary absolute -right-0.5 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold ring-2 ring-card">
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </span>
                {label}
              </>
            )}
          </Link>
        ))}
      </nav>
    </div>
  );
}
