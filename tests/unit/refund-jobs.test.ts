import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ payment: { updateMany: vi.fn(), findMany: vi.fn() } }));
const refunds = vi.hoisted(() => ({ refundPayment: vi.fn(), updateRefundStatus: vi.fn() }));
const notify = vi.hoisted(() => ({ emailRefundStarted: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/payments/refund", () => refunds);
vi.mock("@/server/payments/notify", () => notify);

import { runRefundJobs } from "@/server/payments/refund-jobs";

const now = new Date("2026-12-11T04:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  db.payment.updateMany.mockResolvedValue({ count: 1 });
  db.payment.findMany.mockImplementation(({ where }: { where: { status?: string } }) =>
    where.status === "PAID_NO_SEAT" ? [{ id: "late1" }] : [{ id: "p1", refundRefId: "ref1" }, { id: "p2", refundRefId: "ref2" }],
  );
  refunds.refundPayment.mockResolvedValue("PROCESSING");
  refunds.updateRefundStatus.mockResolvedValueOnce("REFUNDED").mockResolvedValueOnce("PROCESSING");
});

describe("runRefundJobs (the cron)", () => {
  it("sends a refund stuck half-way for more than 10 minutes to an admin, never again by itself", async () => {
    await runRefundJobs(now);
    const { where, data } = db.payment.updateMany.mock.calls[0][0];
    expect(where).toEqual({ refundStatus: "REQUESTING", refundRequestedAt: { lt: new Date("2026-12-11T03:50:00Z") } });
    expect(data.refundStatus).toBe("NEEDS_REVIEW");
  });

  it("refunds money that bought no seat but has no refund yet, and tells the student", async () => {
    await runRefundJobs(now);
    expect(db.payment.findMany.mock.calls[0][0].where).toEqual({ status: "PAID_NO_SEAT", refundStatus: null });
    expect(refunds.refundPayment).toHaveBeenCalledWith("late1", "Paid after the seat was gone", ["PAID_NO_SEAT"], now);
    expect(notify.emailRefundStarted).toHaveBeenCalledWith("late1", "late-payment");
  });

  it("asks SSLCommerz about accepted refunds until it says refunded", async () => {
    await expect(runRefundJobs(now)).resolves.toEqual({ flagged: 1, started: 1, checked: 2, refunded: 1 });
    expect(db.payment.findMany.mock.calls[1][0].where).toEqual({ refundStatus: "PROCESSING", refundRefId: { not: null } });
    expect(refunds.updateRefundStatus).toHaveBeenCalledWith("p1", "ref1", now);
    expect(refunds.updateRefundStatus).toHaveBeenCalledWith("p2", "ref2", now);
  });

  it("emails nobody when the refund didn't start", async () => {
    refunds.refundPayment.mockResolvedValue("FAILED");
    await expect(runRefundJobs(now)).resolves.toMatchObject({ started: 0 });
    expect(notify.emailRefundStarted).not.toHaveBeenCalled();
  });
});
