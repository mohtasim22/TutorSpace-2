import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the session, the seat hold and the database.
const db = vi.hoisted(() => {
  const db = {
    user: { findUnique: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const { requireRole, getCurrentUser } = vi.hoisted(() => ({ requireRole: vi.fn(), getCurrentUser: vi.fn() }));
const { holdSeat } = vi.hoisted(() => ({ holdSeat: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ requireRole, getCurrentUser }));
vi.mock("@/server/booking/hold", () => ({ holdSeat }));

import { bookSeat, bookingPanel } from "@/server/booking/book";

const now = new Date("2026-12-11T04:00:00Z");
const student = { id: "student1", role: "STUDENT", status: "ACTIVE" };

beforeEach(() => {
  vi.clearAllMocks();
  requireRole.mockResolvedValue(student);
  getCurrentUser.mockResolvedValue(student);
  db.user.findUnique.mockResolvedValue({ phone: "01712345678", bookings: [] });
  db.user.update.mockResolvedValue({ id: "student1" });
  holdSeat.mockResolvedValue({ ok: true, bookingId: "booking1", holdExpiresAt: now });
});

describe("bookSeat", () => {
  it("is for students only, and books as the signed-in student", async () => {
    await expect(bookSeat("class1", {}, now)).resolves.toEqual({ ok: true, bookingId: "booking1" });
    expect(requireRole).toHaveBeenCalledWith("STUDENT");
    expect(holdSeat).toHaveBeenCalledWith(db, "class1", "student1", now);
  });

  it("asks for a phone number the first time, before holding a seat", async () => {
    db.user.findUnique.mockResolvedValue({ phone: null });
    const result = await bookSeat("class1", { phone: "12345" }, now);
    expect(result).toMatchObject({ ok: false, fieldErrors: { phone: [expect.stringContaining("Bangladeshi mobile")] } });
    expect(holdSeat).not.toHaveBeenCalled();
  });

  it("saves the phone number in the same transaction as the hold", async () => {
    db.user.findUnique.mockResolvedValue({ phone: null });
    await expect(bookSeat("class1", { phone: "+880 1712-345678" }, now)).resolves.toMatchObject({ ok: true });
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "student1" },
      data: { phone: "01712345678" },
      select: { id: true },
    });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it("doesn't save the phone number if the seat was refused", async () => {
    db.user.findUnique.mockResolvedValue({ phone: null });
    holdSeat.mockResolvedValue({ ok: false, reason: "FULL" });
    await expect(bookSeat("class1", { phone: "01712345678" }, now)).resolves.toMatchObject({
      ok: false,
      message: "Sorry, this class is full.",
    });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("never asks again, or changes a saved number", async () => {
    await bookSeat("class1", { phone: "01999999999" }, now);
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("says plainly why a seat was refused", async () => {
    holdSeat.mockResolvedValue({ ok: false, reason: "STARTED" });
    await expect(bookSeat("class1", {}, now)).resolves.toMatchObject({
      message: "This class has started, so it can't be booked.",
    });
    holdSeat.mockResolvedValue({ ok: false, reason: "ALREADY_BOOKED" });
    await expect(bookSeat("class1", {}, now)).resolves.toMatchObject({ message: "You already have a seat in this class." });
  });
});

// The class starts on Sun 13 Dec, more than 24 hours after "now".
const startsAt = new Date("2026-12-13T12:00:00Z");
const endsAt = new Date("2026-12-13T13:00:00Z");
const panel = (seatsLeft: number, at = now) => bookingPanel({ id: "class1", seatsLeft, startsAt, endsAt }, at);
const agreed = { priceBdt: 400, agreedStartsAt: startsAt, agreedEndsAt: endsAt };

describe("bookingPanel", () => {
  it("asks a visitor to sign in", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(panel(3)).resolves.toEqual({ kind: "signed-out" });
  });

  it("offers no booking to tutors, admins or a suspended student", async () => {
    getCurrentUser.mockResolvedValue({ id: "t1", role: "TUTOR", status: "ACTIVE" });
    await expect(panel(3)).resolves.toEqual({ kind: "not-a-student" });
    getCurrentUser.mockResolvedValue({ id: "s2", role: "STUDENT", status: "SUSPENDED" });
    await expect(panel(3)).resolves.toEqual({ kind: "not-a-student" });
  });

  it("shows the student's own seat, even when the class is full", async () => {
    db.user.findUnique.mockResolvedValue({
      phone: "01712345678",
      bookings: [{ id: "booking1", status: "CONFIRMED", holdExpiresAt: now, ...agreed }],
    });
    await expect(panel(0)).resolves.toEqual({
      kind: "confirmed",
      bookingId: "booking1",
      refundIfCancelled: true,
      timeChanged: false,
      ...agreed, // the price the student paid, not the class's price now
    });
    // Less than 24 hours before the start, cancelling gives no refund, and the panel says so.
    await expect(panel(0, new Date("2026-12-12T12:00:01Z"))).resolves.toMatchObject({ refundIfCancelled: false });
    const until = new Date("2026-12-11T04:15:00Z");
    db.user.findUnique.mockResolvedValue({
      phone: "01712345678",
      bookings: [{ id: "booking1", status: "HELD", holdExpiresAt: until, ...agreed }],
    });
    await expect(panel(0)).resolves.toEqual({ kind: "held", bookingId: "booking1", until, timeChanged: false, ...agreed });
    expect(db.user.findUnique.mock.calls[0][0].select.bookings.where).toEqual({
      classId: "class1",
      OR: [{ status: "CONFIRMED" }, { status: "HELD", holdExpiresAt: { gt: now } }],
    });
  });

  it("shows Full, or the form with the phone field only if no number is saved", async () => {
    await expect(panel(0)).resolves.toEqual({ kind: "full" });
    await expect(panel(2)).resolves.toEqual({ kind: "open", needsPhone: false });
    db.user.findUnique.mockResolvedValue({ phone: null, bookings: [] });
    await expect(panel(2)).resolves.toEqual({ kind: "open", needsPhone: true });
  });
});
