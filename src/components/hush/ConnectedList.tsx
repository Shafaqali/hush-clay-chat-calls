import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { chatsQuery } from "@/lib/api";
import { UserAvatar } from "./UserAvatar";

export function ConnectedList() {
  const navigate = useNavigate();
  const chats = useQuery(chatsQuery());
  return (
    <ul>
      {(chats.data ?? []).map((c) => (
        <li key={c.conversation_id}>
          <button
            type="button"
            onClick={() => navigate({ to: "/chat/$conversationId", params: { conversationId: c.conversation_id } })}
            className="flex w-full items-center gap-3 border-b border-border/50 px-4 py-3 text-left hover:bg-muted/60"
          >
            <UserAvatar path={c.other_avatar_url} name={c.other_display_name} seed={c.other_id} size={48} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{c.other_display_name}</div>
              <div className="truncate text-sm text-muted-foreground">@{c.other_username}</div>
            </div>
            {c.i_blocked && <span className="text-xs font-semibold text-destructive">Blocked</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
