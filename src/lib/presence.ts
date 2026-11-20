import { useSyncExternalStore } from "react";

let online = new Set<string>();
const listeners = new Set<() => void>();
export let activeConversationId: string | null = null;

export function setActiveConversation(id: string | null) {
  activeConversationId = id;
}

export function setOnline(ids: string[]) {
  online = new Set(ids);
  listeners.forEach((l) => l());
}

export function useIsOnline(id: string | null | undefined) {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (id ? online.has(id) : false),
    () => false,
  );
}
