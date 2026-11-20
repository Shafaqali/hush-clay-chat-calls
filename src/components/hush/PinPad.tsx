import { Delete } from "lucide-react";
import { cn } from "@/lib/utils";
import { PIN_MAX } from "@/lib/validation";

export function PinDots({ value, length, error }: { value: string; length?: number | null | undefined; error?: boolean | undefined }) {
  const slots = length ?? Math.max(4, value.length);
  return (
    <div className={cn("flex h-6 items-center justify-center gap-3", error && "animate-shake")}>
      {Array.from({ length: slots }).map((_, i) => (
        <span
          key={i}
          className={cn(
            "h-3.5 w-3.5 rounded-full border-2 transition-all",
            i < value.length ? "scale-110 border-primary bg-primary" : "border-muted-foreground/40",
            error && "border-destructive bg-destructive",
          )}
        />
      ))}
    </div>
  );
}

export function PinPad({
  value,
  onChange,
  max = PIN_MAX,
  onSubmit,
  submitLabel = "OK",
  canSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  max?: number;
  onSubmit?: () => void;
  submitLabel?: string;
  canSubmit?: boolean;
}) {
  const press = (d: string) => value.length < max && onChange(value + d);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const keyCls =
    "flex h-16 items-center justify-center rounded-2xl bg-secondary font-display text-2xl text-secondary-foreground transition active:scale-95 active:bg-accent";
  return (
    <div className="grid grid-cols-3 gap-3">
      {keys.map((k) => (
        <button key={k} type="button" className={keyCls} onClick={() => press(k)}>
          {k}
        </button>
      ))}
      <button type="button" aria-label="Delete digit" className={cn(keyCls, "bg-transparent")} onClick={() => onChange(value.slice(0, -1))}>
        <Delete className="h-6 w-6" />
      </button>
      <button type="button" className={keyCls} onClick={() => press("0")}>
        0
      </button>
      <button
        type="button"
        disabled={!canSubmit}
        onClick={onSubmit}
        className={cn(keyCls, "bg-primary text-base font-semibold text-primary-foreground disabled:opacity-35 font-sans")}
      >
        {submitLabel}
      </button>
    </div>
  );
}
