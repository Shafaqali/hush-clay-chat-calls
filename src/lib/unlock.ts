import { useSyncExternalStore } from "react";

// In-memory only: a reload or sign-out always returns to the disguise screen.
let unlocked = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function isUnlocked() {
  return unlocked;
}
export function setUnlocked(v: boolean) {
  unlocked = v;
  emit();
}
export function lockApp() {
  setUnlocked(false);
}
export function useUnlocked() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => unlocked,
    () => false,
  );
}
