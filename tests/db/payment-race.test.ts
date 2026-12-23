import { afterEach, describe, expect, it, vi } from "vitest";
import { holdSeat } from "@/server/booking/hold";
import { applyPayment } from "@/server/payments/confirm";
import { seatsTaken } from "@/server/booking/seats";
import { makeClass, testDatabaseUrl, testDb } from "./fixtures";

// The confirm step runs here on the real test database; only the gateway's answer is made up
// (it is passed in, as the Validation API would have returned it).
vi.mock("@/lib/db", () => ({ db: {} }));

const options = { maxWait: 30_000, timeout: 30_000 };
const validation = (tranId: string) =>
  ({ ok: true, tranId, valId: `val-${tranId}`, amount: 500, currency: "BDT", bankTranId: "bank", risky: false }) as const;

describe.skipIf(!testDatabaseUrl)("confirming payments, on a real database", () => {
  const db = testDb();
  const cleanups: (() => Promise<void>)[] = [];
  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()!();
  }, 60_000);

  async function heldSeat(seats: number, students: number, holdEndsInMinutes: number) {
    const fixture = await makeClass(db, seats, students);
    cleanups.push(fixture.remove);
    const tranId = `TSRACE${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const booking = await db.booking.create({
      data: {
        classId: fixture.classId,
        studentId: fixture.studentIds[0],
        priceBdt: 500,
        ...fixture.agreed,
        holdExpiresAt: new Date(Date.now() + holdEndsInMinutes * 60_000),
        payments: { create: { tranId, amountBdt: 500 } },
      },
      select: { id: true },
    });
    return { ...fixture, bookingId: booking.id, tranId };
  }

  it("the IPN and the browser confirming at the same moment: confirmed once, never twice", async () => {
    const { bookingId, tranId } = await heldSeat(3, 1, 10);
    const now = new Date();
    const outcomes = await Promise.all([
      db.$transaction((tx) => applyPayment(tx, validation(tranId), now), options),
      db.$transaction((tx) => applyPayment(tx, validation(tranId), now), options),
    ]);
    expect(outcomes.sort()).toEqual(["ALREADY_DONE", "CONFIRMED"]);
    await expect(db.booking.findUnique({ where: { id: bookingId }, select: { status: true } })).resolves.toEqual({
      status: "CONFIRMED",
    });
    await expect(db.payment.findUnique({ where: { tranId }, select: { status: true } })).resolves.toEqual({
      status: "PAID",
    });
  }, 60_000);

  it("a late payment and a new booking racing for the last seat: only one gets it", async () => {
    // Student 0's hold ran out a minute ago; their payment arrives just as student 1 books.
    const { classId, studentIds, tranId } = await heldSeat(1, 2, -1);
    const now = new Date();
    const [paid, held] = await Promise.all([
      db.$transaction((tx) => applyPayment(tx, validation(tranId), now), options),
      db.$transaction((tx) => holdSeat(tx, classId, studentIds[1], now), options),
    ]);
    // Exactly one of them has the seat, whichever reached the lock first.
    expect([paid === "CONFIRMED", held.ok].filter(Boolean)).toHaveLength(1);
    if (paid !== "CONFIRMED") expect(paid).toBe("PAID_NO_SEAT"); // to be refunded
    await expect(db.$transaction((tx) => seatsTaken(tx, classId, now))).resolves.toBe(1);
  }, 60_000);
});
