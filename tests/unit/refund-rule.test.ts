import { describe, expect, it } from "vitest";
import { refundOnCancel, timeChanged } from "@/server/booking/refund-rule";

// The class starts Sun 13 Dec 2026, 6:00 pm in Dhaka (12:00 UTC).
const startsAt = new Date("2026-12-13T12:00:00Z");
const before = (ms: number) => new Date(startsAt.getTime() - ms);
const HOUR = 3_600_000;

describe("refundOnCancel: the 24-hour rule", () => {
  it("a student gets a full refund 24 hours or more before the start", () => {
    expect(refundOnCancel("STUDENT", startsAt, before(48 * HOUR), false)).toBe(true);
    expect(refundOnCancel("STUDENT", startsAt, before(24 * HOUR), false)).toBe(true); // exactly 24 hours: still a refund
  });

  it("a student gets nothing back less than 24 hours before, even by one millisecond", () => {
    expect(refundOnCancel("STUDENT", startsAt, before(24 * HOUR - 1), false)).toBe(false);
    expect(refundOnCancel("STUDENT", startsAt, before(HOUR), false)).toBe(false);
  });

  it("the tutor or an admin cancelling always refunds in full", () => {
    expect(refundOnCancel("TUTOR", startsAt, before(HOUR), false)).toBe(true);
    expect(refundOnCancel("ADMIN", startsAt, before(1), false)).toBe(true);
  });
});

describe("timeChanged: did the tutor move the class after the student booked?", () => {
  const endsAt = new Date(startsAt.getTime() + HOUR);
  const agreed = { agreedStartsAt: startsAt, agreedEndsAt: endsAt };
  const later = (date: Date) => new Date(date.getTime() + 60_000);

  it("is no while the class has the time the student booked, also after it was changed back", () => {
    expect(timeChanged(agreed, { startsAt: new Date(startsAt), endsAt: new Date(endsAt) })).toBe(false);
  });

  it("is yes for a new start, and for a new length alone", () => {
    expect(timeChanged(agreed, { startsAt: later(startsAt), endsAt: later(endsAt) })).toBe(true);
    expect(timeChanged(agreed, { startsAt: later(startsAt), endsAt })).toBe(true);
    expect(timeChanged(agreed, { startsAt, endsAt: later(endsAt) })).toBe(true);
  });

  it("gives the student a full refund however late they cancel", () => {
    expect(refundOnCancel("STUDENT", startsAt, before(1), true)).toBe(true);
  });
});
