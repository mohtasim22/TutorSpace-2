import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the database inside a transaction.
const tx = vi.hoisted(() => ({
  classSlot: { findFirst: vi.fn() },
  booking: { findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn() },
  $queryRaw: vi.fn(),
}));

import { holdSeat } from "@/server/booking/hold";

// "Now": Fri 11 Dec 2026, 10:00 am in Dhaka. The class starts on Sun 13 Dec.
const now = new Date("2026-12-11T04:00:00Z");
const hold = (studentId = "student1") => holdSeat(tx as never, "class1", studentId, now);

beforeEach(() => {
  vi.clearAllMocks();
  tx.$queryRaw.mockResolvedValue([{ id: "class1" }]);
  tx.classSlot.findFirst.mockResolvedValue({
    startsAt: new Date("2026-12-13T12:00:00Z"),
    endsAt: new Date("2026-12-13T13:00:00Z"),
    capacity: 3,
    priceBdt: 500,
  });
  tx.booking.findFirst.mockResolvedValue(null);
  tx.booking.count.mockResolvedValue(0);
  tx.booking.create.mockResolvedValue({ id: "booking1" });
  tx.booking.update.mockResolvedValue({ id: "old" });
});

describe("holdSeat", () => {
  it("locks the class row first, then holds a seat for 15 minutes, keeping the class's price and time", async () => {
    await expect(hold()).resolves.toEqual({
      ok: true,
      bookingId: "booking1",
      holdExpiresAt: new Date("2026-12-11T04:15:00Z"),
    });
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.classSlot.findFirst.mock.invocationCallOrder[0]);
    expect(tx.booking.create).toHaveBeenCalledWith({
      data: {
        classId: "class1",
        studentId: "student1",
        priceBdt: 500,
        agreedStartsAt: new Date("2026-12-13T12:00:00Z"),
        agreedEndsAt: new Date("2026-12-13T13:00:00Z"),
        holdExpiresAt: new Date("2026-12-11T04:15:00Z"),
      },
      select: { id: true },
    });
  });

  it("only books a class the public can see", async () => {
    tx.classSlot.findFirst.mockResolvedValue(null);
    await expect(hold()).resolves.toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(tx.classSlot.findFirst.mock.calls[0][0].where).toEqual({
      id: "class1",
      course: { status: "ACTIVE" },
      tutor: { status: "APPROVED", user: { status: "ACTIVE" } },
    });
    expect(tx.booking.create).not.toHaveBeenCalled();
  });

  it("refuses a class that has started, from the exact start", async () => {
    tx.classSlot.findFirst.mockResolvedValue({ startsAt: now, capacity: 3, priceBdt: 500 });
    await expect(hold()).resolves.toEqual({ ok: false, reason: "STARTED" });
    expect(tx.booking.create).not.toHaveBeenCalled();
  });

  it("refuses when every seat is taken, counting paid seats and holds that haven't run out", async () => {
    tx.booking.count.mockResolvedValue(3);
    await expect(hold()).resolves.toEqual({ ok: false, reason: "FULL" });
    expect(tx.booking.count.mock.calls[0][0].where).toEqual({
      classId: "class1",
      OR: [{ status: "CONFIRMED" }, { status: "HELD", holdExpiresAt: { gt: now } }],
    });
    expect(tx.booking.create).not.toHaveBeenCalled();
  });

  it("gives the last seat away", async () => {
    tx.booking.count.mockResolvedValue(2);
    await expect(hold()).resolves.toMatchObject({ ok: true });
  });

  it("refuses a second seat for a student who has paid", async () => {
    tx.booking.findFirst.mockResolvedValue({ id: "b0", status: "CONFIRMED", holdExpiresAt: now });
    await expect(hold()).resolves.toEqual({ ok: false, reason: "ALREADY_BOOKED" });
    expect(tx.booking.create).not.toHaveBeenCalled();
  });

  it("returns the same hold for a double click, without a second booking or a longer hold", async () => {
    const until = new Date("2026-12-11T04:10:00Z");
    tx.booking.findFirst.mockResolvedValue({ id: "b0", status: "HELD", holdExpiresAt: until });
    await expect(hold()).resolves.toEqual({ ok: true, bookingId: "b0", holdExpiresAt: until });
    expect(tx.booking.create).not.toHaveBeenCalled();
  });

  it("marks the student's own hold that ran out as expired, then holds a fresh seat", async () => {
    tx.booking.findFirst.mockResolvedValue({ id: "b0", status: "HELD", holdExpiresAt: now });
    await expect(hold()).resolves.toMatchObject({ ok: true, bookingId: "booking1" });
    expect(tx.booking.update).toHaveBeenCalledWith({ where: { id: "b0" }, data: { status: "EXPIRED" }, select: { id: true } });
    expect(tx.booking.update.mock.invocationCallOrder[0]).toBeLessThan(tx.booking.create.mock.invocationCallOrder[0]);
  });
});
