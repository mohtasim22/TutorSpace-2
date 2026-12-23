import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the session, the database, the refund steps and the email.
const db = vi.hoisted(() => {
  const db = {
    booking: { findUnique: vi.fn(), updateMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
const refunds = vi.hoisted(() => ({ claimRefund: vi.fn(), sendRefund: vi.fn(), recordRefund: vi.fn() }));
const gateway = vi.hoisted(() => ({ paymentConfig: vi.fn() }));
const notify = vi.hoisted(() => ({ emailRefundStarted: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ getCurrentUser }));
vi.mock("@/server/payments/refund", () => refunds);
vi.mock("@/server/payments/sslcommerz", () => gateway);
vi.mock("@/server/payments/notify", () => notify);

import { cancelBooking } from "@/server/booking/cancel";

// "Now": Fri 11 Dec 2026, 10:00 am in Dhaka. The class starts Sun 13 Dec (more than 24 h away).
const now = new Date("2026-12-11T04:00:00Z");
const farStart = new Date("2026-12-13T12:00:00Z");
const farEnd = new Date("2026-12-13T13:00:00Z");
const student = { id: "student1", role: "STUDENT", status: "ACTIVE" };
const tutor = { id: "tutorUser1", role: "TUTOR", status: "ACTIVE" };
const admin = { id: "admin1", role: "ADMIN", status: "ACTIVE" };
const booking = (changes: Record<string, unknown> = {}) => ({
  status: "CONFIRMED",
  studentId: "student1",
  agreedStartsAt: farStart,
  agreedEndsAt: farEnd,
  class: { startsAt: farStart, endsAt: farEnd, tutor: { userId: "tutorUser1" } },
  payments: [{ id: "payment1" }],
  ...changes,
});
const send = { kind: "send", paymentId: "payment1", refundTransId: "RF1", bankTranId: "bank1", amountBdt: 500 };
const cancel = (expectRefund: boolean | null = true, at = now) => cancelBooking("booking1", expectRefund, at);
const bookingUpdates = () => db.booking.updateMany.mock.calls.map((call) => call[0]);

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue(student);
  gateway.paymentConfig.mockReturnValue({ storeId: "s" });
  db.booking.findUnique.mockImplementation(({ select }: { select: Record<string, unknown> }) =>
    select.classId ? { classId: "class1" } : booking(),
  );
  db.booking.updateMany.mockResolvedValue({ count: 1 });
  db.$queryRaw.mockResolvedValue([{ id: "class1" }]);
  refunds.claimRefund.mockResolvedValue(send);
  refunds.sendRefund.mockResolvedValue({ kind: "accepted", refundRefId: "ref1" });
  refunds.recordRefund.mockResolvedValue("PROCESSING");
});

describe("cancelBooking: who may cancel", () => {
  it("a student cancels only their own booking", async () => {
    getCurrentUser.mockResolvedValue({ ...student, id: "someoneElse" });
    await expect(cancel()).resolves.toEqual({ ok: false, message: "Booking not found." });
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });

  it("a tutor cancels only bookings in their own classes", async () => {
    getCurrentUser.mockResolvedValue({ ...tutor, id: "otherTutor" });
    await expect(cancel(null)).resolves.toMatchObject({ ok: false });
    getCurrentUser.mockResolvedValue(tutor);
    await expect(cancel(null)).resolves.toEqual({ ok: true, refund: "processing", classId: "class1", by: "TUTOR" });
  });

  it("an admin may cancel any booking; a signed-out or suspended person nothing", async () => {
    getCurrentUser.mockResolvedValue(admin);
    await expect(cancel(null)).resolves.toMatchObject({ ok: true });
    getCurrentUser.mockResolvedValue(null);
    await expect(cancel()).resolves.toMatchObject({ ok: false });
    getCurrentUser.mockResolvedValue({ ...student, status: "SUSPENDED" });
    await expect(cancel()).resolves.toMatchObject({ ok: false });
  });

  it("nothing can be cancelled once the class has started", async () => {
    await expect(cancel(true, farStart)).resolves.toEqual({
      ok: false,
      message: "This class has started, so the booking can't be cancelled.",
    });
    expect(refunds.claimRefund).not.toHaveBeenCalled();
  });

  it("checks everything under the class lock", async () => {
    await cancel();
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(refunds.claimRefund.mock.invocationCallOrder[0]);
  });
});

describe("cancelBooking: the refund", () => {
  it("24 hours or more before: refunds the PAID payment, at SSLCommerz BEFORE the booking changes", async () => {
    await expect(cancel(true)).resolves.toEqual({ ok: true, refund: "processing", classId: "class1", by: "STUDENT" });
    expect(refunds.claimRefund).toHaveBeenCalledWith(db, "payment1", ["PAID"], now);
    expect(refunds.sendRefund).toHaveBeenCalledWith(send, "Booking cancelled");
    expect(refunds.sendRefund.mock.invocationCallOrder[0]).toBeLessThan(db.booking.updateMany.mock.invocationCallOrder[0]);
    expect(bookingUpdates()).toEqual([
      {
        where: { id: "booking1", status: "CONFIRMED" },
        data: { status: "CANCELLED", cancelledAt: now, cancelledBy: "STUDENT" },
      },
    ]);
  });

  it("less than 24 hours before: cancelled with no refund", async () => {
    const lateNow = new Date("2026-12-12T12:00:01Z");
    await expect(cancel(false, lateNow)).resolves.toEqual({ ok: true, refund: "none", classId: "class1", by: "STUDENT" });
    expect(refunds.claimRefund).not.toHaveBeenCalled();
    expect(bookingUpdates()[0].data).toMatchObject({ status: "CANCELLED", cancelledBy: "STUDENT" });
  });

  it("refuses when the terms the student saw no longer hold (the 24-hour line was crossed)", async () => {
    const lateNow = new Date("2026-12-12T12:00:01Z");
    await expect(cancel(true, lateNow)).resolves.toMatchObject({ ok: false });
    await expect(cancel(false, now)).resolves.toMatchObject({ ok: false });
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });

  it("the tutor changed the time since: a full refund even an hour before, if that is what the student was shown", async () => {
    const lateNow = new Date("2026-12-13T11:00:00Z");
    db.booking.findUnique.mockImplementation(({ select }: { select: Record<string, unknown> }) =>
      select.classId ? { classId: "class1" } : booking({ agreedStartsAt: new Date("2026-12-13T10:00:00Z") }),
    );
    // The page was opened before the change and still said "no refund": look again first.
    await expect(cancel(false, lateNow)).resolves.toMatchObject({ ok: false });
    expect(refunds.claimRefund).not.toHaveBeenCalled();
    await expect(cancel(true, lateNow)).resolves.toMatchObject({ ok: true, refund: "processing", by: "STUDENT" });
    expect(refunds.claimRefund).toHaveBeenCalledWith(db, "payment1", ["PAID"], lateNow);
  });

  it("the tutor or an admin cancelling refunds even an hour before, and the student is emailed", async () => {
    getCurrentUser.mockResolvedValue(tutor);
    await expect(cancel(null, new Date("2026-12-13T11:00:00Z"))).resolves.toMatchObject({ ok: true, refund: "processing", by: "TUTOR" });
    expect(bookingUpdates()[0].data.cancelledBy).toBe("TUTOR");
    expect(notify.emailRefundStarted).toHaveBeenCalledWith("payment1", "cancelled-by-tutor");
  });

  it("if SSLCommerz clearly says no, the booking stays, so the student keeps the seat", async () => {
    refunds.sendRefund.mockResolvedValue({ kind: "refused", reason: "no" });
    refunds.recordRefund.mockResolvedValue("FAILED");
    await expect(cancel()).resolves.toMatchObject({ ok: false, message: expect.stringMatching(/hasn't changed/) });
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });

  it("if the answer is unclear, the booking is cancelled and an admin checks the money", async () => {
    refunds.sendRefund.mockResolvedValue({ kind: "unclear", reason: "no answer" });
    refunds.recordRefund.mockResolvedValue("NEEDS_REVIEW");
    await expect(cancel()).resolves.toEqual({ ok: true, refund: "review", classId: "class1", by: "STUDENT" });
    expect(bookingUpdates()).toHaveLength(1);
  });

  it("a second click while the refund is being sent changes nothing", async () => {
    refunds.claimRefund.mockResolvedValue({ kind: "stop", outcome: "IN_PROGRESS" });
    await expect(cancel()).resolves.toMatchObject({ ok: false });
    expect(refunds.sendRefund).not.toHaveBeenCalled();
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });

  it("a refund already accepted on an earlier try is never sent again; the cancel just finishes", async () => {
    refunds.claimRefund.mockResolvedValue({ kind: "check", paymentId: "payment1", refundRefId: "ref1" });
    await expect(cancel()).resolves.toEqual({ ok: true, refund: "processing", classId: "class1", by: "STUDENT" });
    expect(refunds.sendRefund).not.toHaveBeenCalled();
    expect(bookingUpdates()).toHaveLength(1);
  });

  it("a refund that can't be made when payments aren't configured leaves the booking alone", async () => {
    gateway.paymentConfig.mockReturnValue(null);
    await expect(cancel()).resolves.toMatchObject({ ok: false });
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });
});

describe("cancelBooking: unpaid and finished bookings", () => {
  it("an unpaid held seat is simply given back, with nothing to refund", async () => {
    db.booking.findUnique.mockImplementation(({ select }: { select: Record<string, unknown> }) =>
      select.classId ? { classId: "class1" } : booking({ status: "HELD", payments: [] }),
    );
    await expect(cancel(null)).resolves.toEqual({ ok: true, refund: "none", classId: "class1", by: "STUDENT" });
    expect(refunds.claimRefund).not.toHaveBeenCalled();
    expect(bookingUpdates()[0].where).toEqual({ id: "booking1", status: { in: ["HELD", "CONFIRMED"] } });
  });

  it("a cancelled or expired booking can't be cancelled again", async () => {
    for (const status of ["CANCELLED", "EXPIRED", "COMPLETED"]) {
      db.booking.findUnique.mockImplementation(({ select }: { select: Record<string, unknown> }) =>
        select.classId ? { classId: "class1" } : booking({ status }),
      );
      await expect(cancel()).resolves.toMatchObject({ ok: false });
    }
    expect(refunds.claimRefund).not.toHaveBeenCalled();
    expect(db.booking.updateMany).not.toHaveBeenCalled();
  });
});
