import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the database (a transaction runs on the same stand-in) and the gateway.
const db = vi.hoisted(() => {
  const db = {
    payment: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const gateway = vi.hoisted(() => ({ paymentConfig: vi.fn(), startRefund: vi.fn(), checkRefund: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/payments/sslcommerz", () => gateway);

import { refundPayment, updateRefundStatus } from "@/server/payments/refund";

const now = new Date("2026-12-11T04:00:00Z");
const payment = (changes: Record<string, unknown> = {}) => ({
  id: "payment1",
  status: "PAID_NO_SEAT",
  amountBdt: 500,
  bankTranId: "bank1",
  refundTransId: null,
  refundRefId: null,
  refundStatus: null,
  ...changes,
});
const refund = () => refundPayment("payment1", "Paid after the seat was gone", ["PAID_NO_SEAT"], now);
const claimed = () => db.payment.update.mock.calls[0]?.[0].data;
const recorded = () => db.payment.updateMany.mock.calls[0]?.[0];

beforeEach(() => {
  vi.clearAllMocks();
  gateway.paymentConfig.mockReturnValue({ storeId: "s", storePassword: "p", baseUrl: "https://x", appUrl: "https://y" });
  gateway.startRefund.mockResolvedValue({ kind: "accepted", refundRefId: "ref1" });
  gateway.checkRefund.mockResolvedValue({ kind: "processing" });
  db.payment.findUnique.mockResolvedValue(payment());
  db.payment.update.mockResolvedValue({ id: "payment1" });
  db.payment.updateMany.mockResolvedValue({ count: 1 });
  db.$queryRaw.mockResolvedValue([{ id: "payment1" }]);
});

describe("refundPayment: money first, with one fixed refund id", () => {
  it("saves the refund_trans_id BEFORE asking SSLCommerz, then records its answer", async () => {
    await expect(refund()).resolves.toBe("PROCESSING");
    const saved = claimed();
    expect(saved).toMatchObject({ refundStatus: "REQUESTING", refundRequestedAt: now });
    expect(saved.refundTransId).toMatch(/^RF[0-9a-f]{26}$/);
    expect(db.payment.update.mock.invocationCallOrder[0]).toBeLessThan(gateway.startRefund.mock.invocationCallOrder[0]);
    expect(gateway.startRefund).toHaveBeenCalledWith(expect.anything(), {
      bankTranId: "bank1",
      refundTransId: saved.refundTransId,
      amountBdt: 500,
      remarks: "Paid after the seat was gone",
    });
    // Only a refund still being asked is changed.
    expect(recorded()).toEqual({
      where: { id: "payment1", refundStatus: "REQUESTING" },
      data: { refundStatus: "PROCESSING", refundRefId: "ref1", refundNote: null },
    });
  });

  it("locks the payment row first, so two callers can't both send it", async () => {
    await refund();
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(db.payment.findUnique.mock.invocationCallOrder[0]);
  });

  it("keeps the same refund_trans_id when it tries again after a clear no", async () => {
    db.payment.findUnique.mockResolvedValue(payment({ refundStatus: "FAILED", refundTransId: "RFsame" }));
    await refund();
    expect(claimed().refundTransId).toBe("RFsame");
  });

  it("a clear no is recorded as FAILED with SSLCommerz's reason", async () => {
    gateway.startRefund.mockResolvedValue({ kind: "refused", reason: "Refund amount must not be more than the payment." });
    await expect(refund()).resolves.toBe("FAILED");
    expect(recorded().data).toEqual({ refundStatus: "FAILED", refundNote: "Refund amount must not be more than the payment." });
  });

  it("an unclear answer goes to an admin, never retried by itself", async () => {
    gateway.startRefund.mockResolvedValue({ kind: "unclear", reason: "The payment gateway didn't answer." });
    await expect(refund()).resolves.toBe("NEEDS_REVIEW");
    expect(recorded().data.refundStatus).toBe("NEEDS_REVIEW");
    expect(recorded().data.refundNote).toMatch(/Check this refund in the SSLCommerz panel/);
  });
});

describe("refundPayment: a retry never refunds twice", () => {
  it("an accepted refund (refund_ref_id saved) is only checked, never sent again", async () => {
    db.payment.findUnique.mockResolvedValue(payment({ refundStatus: "PROCESSING", refundTransId: "RF1", refundRefId: "ref1" }));
    await expect(refund()).resolves.toBe("PROCESSING");
    expect(gateway.startRefund).not.toHaveBeenCalled();
    expect(gateway.checkRefund).toHaveBeenCalledWith(expect.anything(), "ref1");
  });

  it("a refund being sent right now, an unclear one, or a finished one is left alone", async () => {
    for (const [refundStatus, outcome] of [
      ["REQUESTING", "IN_PROGRESS"],
      ["NEEDS_REVIEW", "NEEDS_REVIEW"],
      ["REFUNDED", "REFUNDED"],
    ]) {
      db.payment.findUnique.mockResolvedValue(payment({ refundStatus, refundTransId: "RF1" }));
      await expect(refund()).resolves.toBe(outcome);
    }
    expect(gateway.startRefund).not.toHaveBeenCalled();
    expect(db.payment.update).not.toHaveBeenCalled();
  });

  it("refuses a payment of the wrong kind: a refund for money that bought no seat can't touch a paid seat", async () => {
    db.payment.findUnique.mockResolvedValue(payment({ status: "PAID" }));
    await expect(refund()).resolves.toBe("NOT_REFUNDABLE");
    db.payment.findUnique.mockResolvedValue(payment({ status: "STARTED" }));
    await expect(refund()).resolves.toBe("NOT_REFUNDABLE");
    expect(gateway.startRefund).not.toHaveBeenCalled();
  });

  it("with no bank transaction id, it goes to an admin instead", async () => {
    db.payment.findUnique.mockResolvedValue(payment({ bankTranId: null }));
    await expect(refund()).resolves.toBe("NEEDS_REVIEW");
    expect(claimed()).toMatchObject({ refundStatus: "NEEDS_REVIEW" });
    expect(gateway.startRefund).not.toHaveBeenCalled();
  });

  it("does nothing at all when payments aren't configured", async () => {
    gateway.paymentConfig.mockReturnValue(null);
    await expect(refund()).resolves.toBe("NOT_CONFIGURED");
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("updateRefundStatus: processing, then refunded", () => {
  it("records refunded when SSLCommerz says so", async () => {
    gateway.checkRefund.mockResolvedValue({ kind: "refunded" });
    await expect(updateRefundStatus("payment1", "ref1", now)).resolves.toBe("REFUNDED");
    expect(recorded()).toEqual({
      where: { id: "payment1", refundStatus: "PROCESSING" },
      data: { refundStatus: "REFUNDED", refundedAt: now },
    });
  });

  it("changes nothing while it is still processing or the answer is unclear", async () => {
    await expect(updateRefundStatus("payment1", "ref1", now)).resolves.toBe("PROCESSING");
    gateway.checkRefund.mockResolvedValue({ kind: "unclear", reason: "x" });
    await expect(updateRefundStatus("payment1", "ref1", now)).resolves.toBe("PROCESSING");
    expect(db.payment.updateMany).not.toHaveBeenCalled();
  });

  it("a refund SSLCommerz stopped goes to an admin", async () => {
    gateway.checkRefund.mockResolvedValue({ kind: "stopped", reason: "SSLCommerz says the refund was cancelled." });
    await expect(updateRefundStatus("payment1", "ref1", now)).resolves.toBe("NEEDS_REVIEW");
    expect(recorded().data).toEqual({ refundStatus: "NEEDS_REVIEW", refundNote: "SSLCommerz says the refund was cancelled." });
  });
});
