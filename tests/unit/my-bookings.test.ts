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
  class: { id: "class1", title: "Class", startsAt: later, endsAt: later, course: { title: "C" }, tutor: { displayName: "T" } },
  payments: [] as { status: string }[],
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
    expect(state(row("EXPIRED", { payments: [{ status: "PAID_NO_SEAT" }] }))).toBe("refund-due");
    expect(state(row("HELD", { holdExpiresAt: now, payments: [{ status: "RISKY" }] }))).toBe("in-review");
    expect(state(row("CANCELLED"))).toBe("cancelled");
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
});
