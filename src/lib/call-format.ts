import type { Database } from "@/integrations/supabase/types";

export type CallRow = Database["public"]["Tables"]["calls"]["Row"];
export type CallType = "voice" | "video";

/** How a call appears in the Calls list for the person looking at it. */
export function describeCall(c: Pick<CallRow, "caller_id" | "status" | "answered_at" | "ended_at">, me: string) {
  const outgoing = c.caller_id === me;
  const missed = !outgoing && (c.status === "missed" || c.status === "cancelled");
  let label: string;
  if (c.status === "ended" || (c.status === "accepted" && c.answered_at)) label = outgoing ? "Outgoing" : "Incoming";
  else if (c.status === "declined") label = outgoing ? "Declined" : "You declined";
  else if (c.status === "missed" || c.status === "cancelled") label = outgoing ? "No answer" : "Missed";
  else label = outgoing ? "Calling" : "Ringing";
  return { outgoing, missed, label };
}

export function callDurationMs(c: Pick<CallRow, "answered_at" | "ended_at">) {
  if (!c.answered_at || !c.ended_at) return 0;
  return Math.max(0, new Date(c.ended_at).getTime() - new Date(c.answered_at).getTime());
}

export function clock(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Text shown on the call screen when a call finishes. */
export function endedText(status: string, iAmCaller: boolean) {
  if (status === "declined") return iAmCaller ? "Call declined" : "Call declined";
  if (status === "missed") return iAmCaller ? "No answer" : "Missed call";
  if (status === "cancelled") return iAmCaller ? "Call cancelled" : "Missed call";
  if (status === "failed") return "Couldn't connect";
  if (status === "busy") return "Busy on another call";
  return "Call ended";
}
