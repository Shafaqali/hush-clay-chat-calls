import { describe, expect, it } from "vitest";
import { callDurationMs, clock, describeCall } from "@/lib/call-format";

const ME = "me";
const OTHER = "other";
const base = { answered_at: null, ended_at: null } as const;

describe("call history labels", () => {
  it("a call I didn't pick up shows as missed", () => {
    expect(describeCall({ ...base, caller_id: OTHER, status: "missed" }, ME)).toMatchObject({ missed: true, label: "Missed" });
    expect(describeCall({ ...base, caller_id: OTHER, status: "cancelled" }, ME)).toMatchObject({ missed: true, label: "Missed" });
  });
  it("my unanswered call shows 'No answer', not missed", () => {
    expect(describeCall({ ...base, caller_id: ME, status: "missed" }, ME)).toMatchObject({ missed: false, outgoing: true, label: "No answer" });
  });
  it("declined calls say who declined", () => {
    expect(describeCall({ ...base, caller_id: ME, status: "declined" }, ME).label).toBe("Declined");
    expect(describeCall({ ...base, caller_id: OTHER, status: "declined" }, ME).label).toBe("You declined");
  });
  it("answered calls show direction and length", () => {
    const c = { caller_id: OTHER, status: "ended", answered_at: "2026-01-01T10:00:00Z", ended_at: "2026-01-01T10:02:05Z" };
    expect(describeCall(c, ME).label).toBe("Incoming");
    expect(clock(callDurationMs(c))).toBe("2:05");
  });
});
