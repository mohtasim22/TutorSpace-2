import { describe, expect, it } from "vitest";
import type { BookingStatus } from "@/generated/prisma/enums";
import { liveWindow } from "@/lib/live-window";
import { ADMIN_PASS_MS, decideLiveAccess, pickBooking, type LiveFacts } from "@/server/access/rules";

// The class: Sun 13 Dec 2026, 6:00 to 7:00 pm in Dhaka (12:00 to 13:00 UTC).
// The room opens at 5:45 pm (11:45 UTC) and closes at 7:15 pm (13:15 UTC).
const cls = { startsAt: new Date("2026-12-13T12:00:00Z"), endsAt: new Date("2026-12-13T13:00:00Z"), tutorUserId: "tutor1" };
const opens = new Date("2026-12-13T11:45:00Z");
const closes = new Date("2026-12-13T13:15:00Z");
const during = new Date("2026-12-13T12:30:00Z");
const ms = (date: Date, delta: number) => new Date(date.getTime() + delta);

const student = { id: "student1", role: "STUDENT" as const, status: "ACTIVE" as const };
const tutor = { id: "tutor1", role: "TUTOR" as const, status: "ACTIVE" as const };
const admin = { id: "admin1", role: "ADMIN" as const, status: "ACTIVE" as const };
const facts = (changes: Partial<LiveFacts> = {}): LiveFacts => ({ user: student, cls, bookingStatus: "CONFIRMED", ...changes });

describe("the time window", () => {
  it("opens exactly 15 minutes before the start and closes exactly 15 minutes after the end", () => {
    expect(liveWindow(cls, ms(opens, -1))).toBe("before");
    expect(liveWindow(cls, opens)).toBe("open");
    expect(liveWindow(cls, closes)).toBe("open");
    expect(liveWindow(cls, ms(closes, 1))).toBe("ended");
  });

  it("a paid student gets in from the first to the last millisecond of the window, not outside it", () => {
    expect(decideLiveAccess(facts(), ms(opens, -1))).toMatchObject({ ok: false });
    expect(decideLiveAccess(facts(), opens)).toMatchObject({ ok: true });
    expect(decideLiveAccess(facts(), closes)).toMatchObject({ ok: true });
    expect(decideLiveAccess(facts(), ms(closes, 1))).toEqual({ ok: false, message: "This class has ended." });
  });

  it("the tutor has the same window", () => {
    expect(decideLiveAccess(facts({ user: tutor }), ms(opens, -1))).toMatchObject({ ok: false });
    expect(decideLiveAccess(facts({ user: tutor }), opens)).toMatchObject({ ok: true, isOwner: true });
    expect(decideLiveAccess(facts({ user: tutor }), ms(closes, 1))).toMatchObject({ ok: false });
  });

  it("too early: says when it opens, in Dhaka time (with the day if it isn't today)", () => {
    expect(decideLiveAccess(facts(), new Date("2026-12-13T10:00:00Z"))).toEqual({
      ok: false,
      message: "This class opens at 5:45 pm, 15 minutes before it starts.",
    });
    expect(decideLiveAccess(facts(), new Date("2026-12-11T10:00:00Z"))).toEqual({
      ok: false,
      message: "This class opens at 5:45 pm on Sun 13 Dec, 15 minutes before it starts.",
    });
  });
});

describe("who may enter", () => {
  it("a student with a paid (CONFIRMED) booking, not as the owner, until 15 minutes after the end", () => {
    expect(decideLiveAccess(facts(), during)).toEqual({ ok: true, isOwner: false, passEndsAt: closes });
  });

  it("a student without a paid booking is refused, with a reason for each case", () => {
    const refused: [BookingStatus | null, string][] = [
      [null, "You haven't booked this class."],
      ["HELD", "Your seat is held but not paid yet. Pay for it to join the class."],
      ["EXPIRED", "Your seat hold ran out before it was paid, so you don't have a seat in this class."],
      ["CANCELLED", "Your booking for this class was cancelled."],
    ];
    for (const [bookingStatus, message] of refused) {
      expect(decideLiveAccess(facts({ bookingStatus }), during)).toEqual({ ok: false, message });
    }
  });

  it("the class's own tutor enters as the owner; another tutor is refused", () => {
    expect(decideLiveAccess(facts({ user: tutor, bookingStatus: null }), during)).toEqual({
      ok: true,
      isOwner: true,
      passEndsAt: closes,
    });
    expect(decideLiveAccess(facts({ user: { ...tutor, id: "tutor2" } }), during)).toEqual({
      ok: false,
      message: "This is not your class.",
    });
  });

  it("an admin enters any class at any time, as an owner, with a pass of at least 2 hours", () => {
    const days = new Date("2026-12-01T00:00:00Z");
    expect(decideLiveAccess(facts({ user: admin, bookingStatus: null }), days)).toEqual({
      ok: true,
      isOwner: true,
      passEndsAt: closes, // the class's own end is later than 2 hours from now
    });
    const after = new Date("2026-12-14T00:00:00Z");
    expect(decideLiveAccess(facts({ user: admin }), after)).toEqual({
      ok: true,
      isOwner: true,
      passEndsAt: ms(after, ADMIN_PASS_MS),
    });
  });

  it("a signed-out person, a suspended account and a missing class are refused, whatever the role", () => {
    expect(decideLiveAccess(facts({ user: null }), during)).toEqual({ ok: false, message: "Please sign in to join this class." });
    for (const user of [student, tutor, admin]) {
      expect(decideLiveAccess(facts({ user: { ...user, status: "SUSPENDED" } }), during)).toEqual({
        ok: false,
        message: "Your account is suspended, so you can't join classes.",
      });
      expect(decideLiveAccess(facts({ user, cls: null }), during)).toEqual({ ok: false, message: "This class doesn't exist." });
    }
  });

  it("the right to enter is checked before the time: an outsider is told they haven't booked", () => {
    expect(decideLiveAccess(facts({ bookingStatus: null }), ms(opens, -60_000))).toEqual({
      ok: false,
      message: "You haven't booked this class.",
    });
  });
});

describe("which booking counts when a student has several for one class", () => {
  const at = (minutes: number) => new Date(Date.UTC(2026, 11, 10, 0, minutes));
  it("a paid one wins over older cancelled ones; a held one over an expired one", () => {
    expect(pickBooking([{ status: "CANCELLED", createdAt: at(1) }, { status: "CONFIRMED", createdAt: at(0) }])).toBe("CONFIRMED");
    expect(pickBooking([{ status: "EXPIRED", createdAt: at(2) }, { status: "HELD", createdAt: at(1) }])).toBe("HELD");
  });
  it("with nothing active, the most recent; with nothing at all, none", () => {
    expect(pickBooking([{ status: "EXPIRED", createdAt: at(1) }, { status: "CANCELLED", createdAt: at(2) }])).toBe("CANCELLED");
    expect(pickBooking([])).toBeNull();
  });
});
