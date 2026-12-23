import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ booking: { findMany: vi.fn() } }));
const { requireRole } = vi.hoisted(() => ({ requireRole: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ requireRole }));

import { bookingState, listMyBookings } from "@/server/booking/mine";

// "Now": Fri 11 Dec 2026, 10:00 am in Dhaka.
const now = new Date("2026-12-11T04:00:00Z");
const later = new Date("2026-12-13T12:00:00Z");
const earlier = new Date("2026-12-10T12:00:00Z");
const row = (status: string, changes: Record<string, unknown> = {}) => ({
  id: `${status}-${Math.random()}`,
  status,
  holdExpiresAt: new Date("2026-12-11T04:10:00Z"),
  priceBdt: 500,
  agreedStartsAt: later,
  agreedEndsAt: later,
  class: { id: "class1", title: "Class", startsAt: later, endsAt: later, course: { title: "C" }, tutor: { displayName: "T" } },
  payments: [] as { status: string; refundStatus: string | null; amountBdt?: number }[],
  ...changes,
});

beforeEach(() => {
  vi.clearAllMocks();
  requireRole.mockResolvedValue({ id: "student1" });
  db.booking.findMany.mockResolvedValue([]);
});

describe("bookingState", () => {
  const state = (r: ReturnType<typeof row>) => bookingState(r as never, now);

  it("a paid seat is booked until the class ends, then finished", () => {
    expect(state(row("CONFIRMED"))).toBe("booked");
    expect(state(row("CONFIRMED", { class: { endsAt: earlier } }))).toBe("finished");
    expect(state(row("COMPLETED", { class: { endsAt: earlier } }))).toBe("finished");
  });

  it("a hold is held while it runs, expired after", () => {
    expect(state(row("HELD"))).toBe("held");
    expect(state(row("HELD", { holdExpiresAt: now }))).toBe("expired");
    expect(state(row("EXPIRED"))).toBe("expired");
  });

  it("money that bought no seat shows as a refund due; a risky payment as being checked", () => {
    expect(state(row("EXPIRED", { payments: [{ status: "PAID_NO_SEAT", refundStatus: null }] }))).toBe("refund-due");
    expect(state(row("HELD", { holdExpiresAt: now, payments: [{ status: "RISKY", refundStatus: null }] }))).toBe("in-review");
    expect(state(row("CANCELLED"))).toBe("cancelled");
  });

  it("follows a refund: processing, then refunded; an unclear one is being checked", () => {
    const paid = (refundStatus: string | null) => [{ status: "PAID", refundStatus }];
    expect(state(row("CANCELLED", { payments: paid("REQUESTING") }))).toBe("refund-processing");
    expect(state(row("CANCELLED", { payments: paid("PROCESSING") }))).toBe("refund-processing");
    expect(state(row("CANCELLED", { payments: paid("REFUNDED") }))).toBe("refunded");
    expect(state(row("CANCELLED", { payments: paid("NEEDS_REVIEW") }))).toBe("refund-review");
    // Cancelled less than 24 hours before: no refund, simply cancelled.
    expect(state(row("CANCELLED", { payments: paid(null) }))).toBe("cancelled");
    // A refund that SSLCommerz refused leaves the booking as it was: still booked.
    expect(state(row("CONFIRMED", { payments: paid("FAILED") }))).toBe("booked");
    // Money that bought no seat: due, then on its way, then back.
    const late = (refundStatus: string | null) => [{ status: "PAID_NO_SEAT", refundStatus }];
    expect(state(row("EXPIRED", { payments: late("PROCESSING") }))).toBe("refund-processing");
    expect(state(row("EXPIRED", { payments: late("REFUNDED") }))).toBe("refunded");
  });
});

describe("listMyBookings", () => {
  it("lists only the signed-in student's bookings, with public class fields only", async () => {
    await listMyBookings(now);
    expect(requireRole).toHaveBeenCalledWith("STUDENT");
    const query = db.booking.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ studentId: "student1" });
    expect(query.select.class.select.tutor).toEqual({ select: { displayName: true } });
    expect(JSON.stringify(query.select)).not.toMatch(/email|phone/);
  });

  it("puts booked and held seats under upcoming, hides plain expired holds", async () => {
    db.booking.findMany.mockResolvedValue([
      row("CONFIRMED"),
      row("HELD"),
      row("EXPIRED"),
      row("EXPIRED", { payments: [{ status: "PAID_NO_SEAT" }] }),
      row("CONFIRMED", { class: { endsAt: earlier } }),
    ]);
    const { upcoming, other } = await listMyBookings(now);
    expect(upcoming.map((b) => b.state)).toEqual(["booked", "held"]);
    expect(other.map((b) => b.state).sort()).toEqual(["finished", "refund-due"]);
  });

  it("shows the refund terms before the student cancels: full 24 hours or more before, none after", async () => {
    const soon = new Date("2026-12-12T03:59:59Z"); // 23:59:59 before "now" + 24 h
    const dayAway = new Date("2026-12-12T04:00:00Z"); // exactly 24 hours away
    db.booking.findMany.mockResolvedValue([
      row("CONFIRMED", { id: "a", agreedStartsAt: dayAway, class: { ...row("x").class, startsAt: dayAway, endsAt: later } }),
      row("CONFIRMED", { id: "b", agreedStartsAt: soon, class: { ...row("x").class, startsAt: soon, endsAt: later } }),
      row("HELD", { id: "c" }),
    ]);
    const { upcoming } = await listMyBookings(now);
    const byId = Object.fromEntries(upcoming.map((b) => [b.id, b]));
    expect(byId.a).toMatchObject({ canCancel: true, refundIfCancelled: true });
    expect(byId.b).toMatchObject({ canCancel: true, refundIfCancelled: false });
    expect(byId.c).toMatchObject({ canCancel: true, refundIfCancelled: false });
    expect(upcoming.some((b) => b.timeChanged)).toBe(false);
  });

  it("says when the tutor changed the time, and that a paid seat is then refunded in full, however late", async () => {
    const soon = new Date("2026-12-11T05:00:00Z"); // an hour away
    const moved = { agreedStartsAt: earlier, class: { ...row("x").class, startsAt: soon, endsAt: later } };
    db.booking.findMany.mockResolvedValue([row("CONFIRMED", { id: "a", ...moved }), row("HELD", { id: "b", ...moved })]);
    const { upcoming } = await listMyBookings(now);
    const byId = Object.fromEntries(upcoming.map((b) => [b.id, b]));
    expect(byId.a).toMatchObject({ timeChanged: true, refundIfCancelled: true });
    expect(byId.b).toMatchObject({ timeChanged: true, refundIfCancelled: false }); // nothing paid, nothing to refund
  });
});
