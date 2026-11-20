import { useRef } from "react";

export function useLongPress(cb: () => void, ms = 600) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = () => {
    fired.current = false;
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => {
      fired.current = true;
      cb();
    }, ms);
  };
  const cancel = () => {
    if (t.current) clearTimeout(t.current);
    t.current = null;
  };
  const handlers = {
    onPointerDown: start,
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  // Non-enumerable so spreading the handlers onto an element doesn't leak it as a DOM prop
  Object.defineProperty(handlers, "firedRef", { value: fired, enumerable: false });
  return handlers as typeof handlers & { readonly firedRef: typeof fired };
}
