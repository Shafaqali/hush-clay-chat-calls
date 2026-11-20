import { Check, CheckCheck, Clock, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type TickState = "sending" | "failed" | "sent" | "delivered" | "read";

export function tickFor(createdAt: string, deliveredAt: string | null | undefined, seenAt: string | null | undefined): TickState {
  const t = new Date(createdAt).getTime();
  if (seenAt && new Date(seenAt).getTime() >= t) return "read";
  if (deliveredAt && new Date(deliveredAt).getTime() >= t) return "delivered";
  return "sent";
}

export function Ticks({ state, className }: { state: TickState; className?: string }) {
  const cls = cn("h-4 w-4 shrink-0", className);
  if (state === "sending") return <Clock className={cn(cls, "h-3.5 w-3.5 opacity-60")} aria-label="Sending" />;
  if (state === "failed") return <AlertCircle className={cn(cls, "text-destructive")} aria-label="Not sent" />;
  if (state === "sent") return <Check className={cn(cls, "opacity-60")} aria-label="Sent" />;
  if (state === "delivered") return <CheckCheck className={cn(cls, "opacity-60")} aria-label="Delivered" />;
  return <CheckCheck className={cn(cls, "text-tick-read")} aria-label="Read" />;
}
