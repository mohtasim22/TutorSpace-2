import { describe, expect, it } from "vitest";
import { refundOnCancel } from "@/server/booking/refund-rule";

// The class starts Sun 13 Dec 2026, 6:00 pm in Dhaka (12:00 UTC).
const startsAt = new Date("2026-12-13T12:00:00Z");
const before = (ms: number) => new Date(startsAt.getTime() - ms);
const HOUR = 3_600_000;

describe("refundOnCancel: the 24-hour rule", () => {
  it("a student gets a full refund 24 hours or more before the start", () => {
    expect(refundOnCancel("STUDENT", startsAt, before(48 * HOUR))).toBe(true);
    expect(refundOnCancel("STUDENT", startsAt, before(24 * HOUR))).toBe(true); // exactly 24 hours: still a refund
  });

  it("a student gets nothing back less than 24 hours before, even by one millisecond", () => {
    expect(refundOnCancel("STUDENT", startsAt, before(24 * HOUR - 1))).toBe(false);
    expect(refundOnCancel("STUDENT", startsAt, before(HOUR))).toBe(false);
  });

  it("the tutor or an admin cancelling always refunds in full", () => {
    expect(refundOnCancel("TUTOR", startsAt, before(HOUR))).toBe(true);
    expect(refundOnCancel("ADMIN", startsAt, before(1))).toBe(true);
  });
});
