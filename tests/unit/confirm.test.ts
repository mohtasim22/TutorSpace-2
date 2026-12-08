import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the database (a transaction runs on the same stand-in) and the gateway.
const db = vi.hoisted(() => {
  const db = {
    payment: { findUnique: vi.fn(), update: vi.fn() },
    booking: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), count: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const gateway = vi.hoisted(() => ({ paymentConfig: vi.fn(), validatePayment: vi.fn() }));
const refunds = vi.hoisted(() => ({ refundPayment: vi.fn() }));
const notify = vi.hoisted(() => ({ emailRefundStarted: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/payments/sslcommerz", () => gateway);
vi.mock("@/server/payments/refund", () => refunds);
vi.mock("@/server/payments/notify", () => notify);

import { confirmPayment } from "@/server/payments/confirm";

// "Now": Fri 11 Dec 2026, 10:00 am in Dhaka. The class starts on Sun 13 Dec.
const now = new Date("2026-12-11T04:00:00Z");
const valid = { ok: true, tranId: "TS1", valId: "val1", amount: 500, currency: "BDT", bankTranId: "bank1", risky: false };
const booking = (changes: Record<string, unknown> = {}) => ({
  id: "booking1",
  status: "HELD",
  holdExpiresAt: new Date("2026-12-11T04:10:00Z"), // still running
  studentId: "student1",
  classId: "class1",
  class: { startsAt: new Date("2026-12-13T12:00:00Z"), capacity: 3 },
  ...changes,
});
function paymentRow(status = "STARTED", bookingChanges: Record<string, unknown> = {}) {
  return { id: "payment1", status, amountBdt: 500, booking: booking(bookingChanges) };
}
const confirm = () => confirmPayment("val1", now);

beforeEach(() => {
  vi.clearAllMocks();
  gateway.paymentConfig.mockReturnValue({ storeId: "s", storePassword: "p", baseUrl: "https://x", appUrl: "https://y" });
  gateway.validatePayment.mockResolvedValue(valid);
  db.payment.findUnique.mockResolvedValue(paymentRow());
  db.payment.update.mockResolvedValue({ id: "payment1" });
  db.booking.findFirst.mockResolvedValue(null);
  db.booking.update.mockResolvedValue({ id: "other" });
  db.booking.updateMany.mockResolvedValue({ count: 1 });
  db.booking.count.mockResolvedValue(0);
  db.$queryRaw.mockResolvedValue([{ id: "class1" }]);
  refunds.refundPayment.mockResolvedValue("PROCESSING");
});

const paymentStatus = () => db.payment.update.mock.calls[0]?.[0].data.status;

describe("confirmPayment: what is trusted", () => {
  it("asks the Validation API about the val_id and nothing else", async () => {
    await confirm();
    expect(gateway.validatePayment).toHaveBeenCalledWith(expect.anything(), "val1");
  });

  it("changes nothing when the gateway doesn't say VALID", async () => {
    gateway.validatePayment.mockResolvedValue({ ok: false, reason: "Not paid (FAILED)." });
    await expect(confirm()).resolves.toEqual({ outcome: "NOT_PAID", classId: null });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("changes nothing when the amount or the currency doesn't match the booking", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    gateway.validatePayment.mockResolvedValue({ ...valid, amount: 10 });
    await expect(confirm()).resolves.toMatchObject({ outcome: "NOT_PAID" });
    gateway.validatePayment.mockResolvedValue({ ...valid, currency: "USD" });
    await expect(confirm()).resolves.toMatchObject({ outcome: "NOT_PAID" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("changes nothing for a tran_id we never made, an empty val_id, or no payment settings", async () => {
    db.payment.findUnique.mockResolvedValue(null);
    await expect(confirm()).resolves.toEqual({ outcome: "UNKNOWN", classId: null });
    await expect(confirmPayment("", now)).resolves.toMatchObject({ outcome: "NOT_PAID" });
    gateway.paymentConfig.mockReturnValue(null);
    await expect(confirm()).resolves.toMatchObject({ outcome: "NOT_CONFIGURED" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("confirmPayment: what it changes", () => {
  it("confirms a held seat, with the class row locked first", async () => {
    await expect(confirm()).resolves.toEqual({ outcome: "CONFIRMED", classId: "class1" });
    expect(db.$queryRaw).toHaveBeenCalled();
    expect(db.booking.updateMany).toHaveBeenCalledWith({
      where: { id: "booking1", status: { in: ["HELD", "EXPIRED"] } },
      data: { status: "CONFIRMED", confirmedAt: now },
    });
    expect(db.payment.update).toHaveBeenCalledWith({
      where: { id: "payment1" },
      data: { status: "PAID", valId: "val1", bankTranId: "bank1", paidAt: now },
      select: { id: true },
    });
  });

  it("is idempotent: the second caller (IPN or browser) changes nothing", async () => {
    db.payment.findUnique.mockResolvedValue(paymentRow("PAID", { status: "CONFIRMED" }));
    await expect(confirm()).resolves.toMatchObject({ outcome: "ALREADY_DONE" });
    expect(db.booking.updateMany).not.toHaveBeenCalled();
    expect(db.payment.update).not.toHaveBeenCalled();
  });

  it("never confirms a payment SSLCommerz marked risky", async () => {
    gateway.validatePayment.mockResolvedValue({ ...valid, risky: true });
    await expect(confirm()).resolves.toMatchObject({ outcome: "RISKY" });
    expect(paymentStatus()).toBe("RISKY");
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });

  it("never changes a cancelled booking, and never confirms a seat twice", async () => {
    for (const status of ["CANCELLED", "CONFIRMED", "COMPLETED"]) {
      vi.clearAllMocks();
      db.payment.findUnique.mockResolvedValue(paymentRow("STARTED", { status }));
      await expect(confirm()).resolves.toMatchObject({ outcome: "PAID_NO_SEAT" });
      expect(paymentStatus()).toBe("PAID_NO_SEAT");
      expect(db.booking.updateMany).not.toHaveBeenCalled();
    }
  });

  it("gives no seat once the class has started", async () => {
    db.payment.findUnique.mockResolvedValue(paymentRow("STARTED", { class: { startsAt: now, capacity: 3 } }));
    await expect(confirm()).resolves.toMatchObject({ outcome: "PAID_NO_SEAT" });
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });
});

describe("confirmPayment: a late payment (after the 15-minute hold)", () => {
  const late = { holdExpiresAt: new Date("2026-12-11T03:50:00Z") };

  it("confirms a late payment when a seat is free, and records 'paid, no seat' when the room is full", async () => {
    db.payment.findUnique.mockResolvedValue(paymentRow("STARTED", late));
    db.booking.count.mockResolvedValue(2);
    await expect(confirm()).resolves.toMatchObject({ outcome: "CONFIRMED" });

    vi.clearAllMocks();
    db.payment.findUnique.mockResolvedValue(paymentRow("STARTED", { ...late, status: "EXPIRED" }));
    db.booking.count.mockResolvedValue(3);
    await expect(confirm()).resolves.toMatchObject({ outcome: "PAID_NO_SEAT" });
    expect(paymentStatus()).toBe("PAID_NO_SEAT");
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });

  it("if the student booked again and hasn't paid that hold, the paid booking takes its place", async () => {
    db.payment.findUnique.mockResolvedValue(paymentRow("STARTED", { ...late, status: "EXPIRED" }));
    db.booking.findFirst.mockResolvedValue({ id: "booking2", status: "HELD", holdExpiresAt: new Date("2026-12-11T04:12:00Z") });
    await expect(confirm()).resolves.toMatchObject({ outcome: "CONFIRMED" });
    expect(db.booking.update).toHaveBeenCalledWith({ where: { id: "booking2" }, data: { status: "EXPIRED" }, select: { id: true } });
    expect(db.booking.update.mock.invocationCallOrder[0]).toBeLessThan(db.booking.updateMany.mock.invocationCallOrder[0]);
  });

  it("if the student already has a paid seat in this class, the late payment gets no second one", async () => {
    db.payment.findUnique.mockResolvedValue(paymentRow("STARTED", { ...late, status: "EXPIRED" }));
    db.booking.findFirst.mockResolvedValue({ id: "booking2", status: "CONFIRMED", holdExpiresAt: now });
    await expect(confirm()).resolves.toMatchObject({ outcome: "PAID_NO_SEAT" });
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });
});

describe("confirmPayment: money that bought no seat goes straight back", () => {
  it("an IPN for a cancelled booking: the booking is untouched, and the payment is refunded and the student emailed", async () => {
    db.payment.findUnique.mockResolvedValue(paymentRow("STARTED", { status: "CANCELLED" }));
    await expect(confirm()).resolves.toMatchObject({ outcome: "PAID_NO_SEAT" });
    expect(db.booking.updateMany).not.toHaveBeenCalled();
    expect(db.booking.update).not.toHaveBeenCalled();
    // Only money that bought no seat can be refunded this way.
    expect(refunds.refundPayment).toHaveBeenCalledWith("payment1", "Paid after the seat was gone", ["PAID_NO_SEAT"], now);
    expect(notify.emailRefundStarted).toHaveBeenCalledWith("payment1", "late-payment");
    // The payment was recorded before the refund was asked for.
    expect(db.payment.update.mock.invocationCallOrder[0]).toBeLessThan(refunds.refundPayment.mock.invocationCallOrder[0]);
  });

  it("a confirmed, risky or repeated payment is never refunded here", async () => {
    await confirm();
    gateway.validatePayment.mockResolvedValue({ ...valid, risky: true });
    await confirm();
    db.payment.findUnique.mockResolvedValue(paymentRow("PAID_NO_SEAT"));
    await expect(confirm()).resolves.toMatchObject({ outcome: "ALREADY_DONE" });
    expect(refunds.refundPayment).not.toHaveBeenCalled();
  });

  it("if the refund can't start now, the payment is still recorded (the cron retries) and no email goes out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.payment.findUnique.mockResolvedValue(paymentRow("STARTED", { status: "CANCELLED" }));
    refunds.refundPayment.mockRejectedValue(new Error("database busy"));
    await expect(confirm()).resolves.toMatchObject({ outcome: "PAID_NO_SEAT" });
    expect(paymentStatus()).toBe("PAID_NO_SEAT");
    expect(notify.emailRefundStarted).not.toHaveBeenCalled();
  });
});
