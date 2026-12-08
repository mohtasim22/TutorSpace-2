import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const db = {
    payment: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const { requireRole } = vi.hoisted(() => ({ requireRole: vi.fn() }));
const { giveSeat } = vi.hoisted(() => ({ giveSeat: vi.fn() }));
const refunds = vi.hoisted(() => ({ refundPayment: vi.fn() }));
const notify = vi.hoisted(() => ({ emailRefundStarted: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ requireRole }));
vi.mock("@/server/payments/confirm", () => ({ giveSeat }));
vi.mock("@/server/payments/refund", () => refunds);
vi.mock("@/server/payments/notify", () => notify);

import { decidePayment, listPaymentsToCheck } from "@/server/admin/payments";

const now = new Date("2026-12-11T04:00:00Z");
const risky = { status: "RISKY", refundStatus: null, booking: { id: "booking1", classId: "class1" } };

beforeEach(() => {
  vi.clearAllMocks();
  requireRole.mockResolvedValue({ id: "admin1" });
  db.payment.findUnique.mockImplementation(({ select }: { select: Record<string, unknown> }) =>
    select.status ? risky : { booking: { classId: "class1" } },
  );
  db.payment.update.mockResolvedValue({ id: "payment1" });
  db.payment.updateMany.mockResolvedValue({ count: 1 });
  db.payment.findMany.mockResolvedValue([]);
  db.$queryRaw.mockResolvedValue([{ id: "class1" }]);
  giveSeat.mockResolvedValue(true);
  refunds.refundPayment.mockResolvedValue("PROCESSING");
});

describe("Payments to check (admin)", () => {
  it("is for admins only, and lists names, never emails or phones", async () => {
    await listPaymentsToCheck();
    expect(requireRole).toHaveBeenCalledWith("ADMIN");
    expect(JSON.stringify(db.payment.findMany.mock.calls[0][0].select)).not.toMatch(/email|phone/);
    await decidePayment("payment1", "refund", now);
    expect(requireRole).toHaveBeenLastCalledWith("ADMIN");
  });

  it("accepting a risky payment gives the seat under the class lock, if one is free", async () => {
    await expect(decidePayment("payment1", "accept", now)).resolves.toEqual({ ok: true, done: "accepted" });
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(giveSeat.mock.invocationCallOrder[0]);
    expect(db.payment.update.mock.calls[0][0].data).toEqual({ status: "PAID" });
    expect(refunds.refundPayment).not.toHaveBeenCalled();
  });

  it("accepting when the room is full now refunds it instead", async () => {
    giveSeat.mockResolvedValue(false);
    await expect(decidePayment("payment1", "accept", now)).resolves.toEqual({ ok: true, done: "no-seat" });
    expect(db.payment.update.mock.calls[0][0].data).toEqual({ status: "PAID_NO_SEAT" });
    expect(refunds.refundPayment).toHaveBeenCalledWith("payment1", expect.any(String), ["PAID_NO_SEAT"], now);
  });

  it("a payment handled already (by another admin) is not changed", async () => {
    db.payment.findUnique.mockImplementation(({ select }: { select: Record<string, unknown> }) =>
      select.status ? { ...risky, status: "PAID" } : { booking: { classId: "class1" } },
    );
    await expect(decidePayment("payment1", "accept", now)).resolves.toMatchObject({ ok: false });
    expect(giveSeat).not.toHaveBeenCalled();
  });

  it("refunding a risky payment can only touch a risky payment", async () => {
    await decidePayment("payment1", "refund", now);
    expect(refunds.refundPayment).toHaveBeenCalledWith("payment1", expect.any(String), ["RISKY"], now);
  });

  it("'it was refunded' only closes an unclear refund", async () => {
    await expect(decidePayment("payment1", "mark-refunded", now)).resolves.toMatchObject({ ok: true });
    expect(db.payment.updateMany.mock.calls[0][0].where).toEqual({ id: "payment1", refundStatus: "NEEDS_REVIEW" });
    db.payment.updateMany.mockResolvedValue({ count: 0 });
    await expect(decidePayment("payment1", "mark-refunded", now)).resolves.toMatchObject({ ok: false });
  });

  it("'send again' is the admin's decision, and never for a booking that still has its seat", async () => {
    await expect(decidePayment("payment1", "send-again", now)).resolves.toMatchObject({ ok: true });
    expect(db.payment.updateMany.mock.calls[0][0].where).toEqual({
      id: "payment1",
      refundStatus: { in: ["NEEDS_REVIEW", "FAILED"] },
      NOT: { status: "PAID", booking: { status: "CONFIRMED" } },
    });
    expect(refunds.refundPayment).toHaveBeenCalledTimes(1);
    db.payment.updateMany.mockResolvedValue({ count: 0 });
    await expect(decidePayment("payment1", "send-again", now)).resolves.toMatchObject({ ok: false });
    expect(refunds.refundPayment).toHaveBeenCalledTimes(1);
  });
});
