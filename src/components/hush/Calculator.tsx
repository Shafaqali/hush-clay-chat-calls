import { useCallback, useEffect, useRef, useState } from "react";
import { Delete } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  backspace,
  clearAll,
  equals,
  initialCalc,
  inputDecimal,
  inputDigit,
  percent,
  pinCandidate,
  setOperator,
  toggleSign,
  type CalcState,
  type Operator,
} from "@/lib/calculator";
import { useLongPress } from "@/hooks/use-long-press";

export function Calculator({
  unlockAction,
  onAttempt,
  onSecretHold,
}: {
  unlockAction: "equals" | "percent";
  onAttempt: (pin: string) => void;
  onSecretHold?: () => void;
}) {
  const [s, setS] = useState<CalcState>(initialCalc);
  const stateRef = useRef(s);
  stateRef.current = s;

  const handle = useCallback(
    (key: string) => {
      const cur = stateRef.current;
      if (/^\d$/.test(key)) return setS(inputDigit(cur, key));
      if (key === ".") return setS(inputDecimal(cur));
      if (key === "AC") return setS(clearAll());
      if (key === "⌫") return setS(backspace(cur));
      if (key === "±") return setS(toggleSign(cur));
      if (key === "%") {
        const pin = unlockAction === "percent" ? pinCandidate(cur) : null;
        setS(percent(cur));
        if (pin) onAttempt(pin);
        return;
      }
      if (key === "=") {
        const pin = unlockAction === "equals" ? pinCandidate(cur) : null;
        setS(equals(cur));
        if (pin) onAttempt(pin);
        return;
      }
      if (["+", "-", "×", "÷"].includes(key)) return setS(setOperator(cur, key as Operator));
    },
    [onAttempt, unlockAction],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, string> = { "*": "×", "/": "÷", Enter: "=", Backspace: "⌫", Escape: "AC", ",": "." };
      const k = map[e.key] ?? e.key;
      if (/^[\d.+\-×÷=%]$/.test(k) || k === "⌫" || k === "AC") {
        e.preventDefault();
        handle(k);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handle]);

  const hold = useLongPress(() => onSecretHold?.(), 2500);
  const len = s.display.length;
  const size = len > 11 ? "text-4xl" : len > 8 ? "text-5xl" : "text-[4.25rem]";

  const rows: { k: string; kind: "num" | "fn" | "op"; label?: React.ReactNode; aria?: string }[][] = [
    [
      { k: "AC", kind: "fn", aria: "Clear" },
      { k: "⌫", kind: "fn", label: <Delete className="h-6 w-6" />, aria: "Delete" },
      { k: "%", kind: "fn", aria: "Percent" },
      { k: "÷", kind: "op", aria: "Divide" },
    ],
    [{ k: "7", kind: "num" }, { k: "8", kind: "num" }, { k: "9", kind: "num" }, { k: "×", kind: "op" }],
    [{ k: "4", kind: "num" }, { k: "5", kind: "num" }, { k: "6", kind: "num" }, { k: "-", kind: "op", label: "−" }],
    [{ k: "1", kind: "num" }, { k: "2", kind: "num" }, { k: "3", kind: "num" }, { k: "+", kind: "op" }],
    [{ k: "±", kind: "num", label: "+/−" }, { k: "0", kind: "num" }, { k: ".", kind: "num" }, { k: "=", kind: "op" }],
  ];

  return (
    <div className="flex h-full flex-col bg-calc-bg text-calc-display">
      <div className="flex flex-1 flex-col justify-end px-6 pb-6 pt-10" {...hold}>
        <div className="min-h-7 truncate text-right font-display text-xl font-light text-calc-muted" aria-live="polite">
          {s.expression}
        </div>
        <output className={cn("block truncate text-right font-display font-light tracking-tight transition-all", size)} aria-label="Result">
          {s.display}
        </output>
      </div>
      <div className="grid grid-cols-4 gap-3 px-5 pb-8 pb-safe">
        {rows.flat().map((b, i) => {
          const active = b.kind === "op" && s.operator === b.k && s.waiting;
          return (
            <button
              key={i}
              type="button"
              aria-label={b.aria ?? b.k}
              onClick={() => handle(b.k)}
              className={cn(
                "calc-key aspect-square",
                b.kind === "num" && "bg-calc-key text-calc-key-foreground",
                b.kind === "fn" && "bg-calc-fn text-calc-fn-foreground text-2xl",
                b.kind === "op" && "bg-calc-op text-calc-op-foreground text-[2rem]",
                active && "bg-calc-op-foreground text-calc-op",
              )}
            >
              {b.label ?? b.k}
            </button>
          );
        })}
      </div>
    </div>
  );
}
