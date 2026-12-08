import "server-only";
import { db } from "@/lib/db";
import { emailRefundStarted } from "@/server/payments/notify";
import { refundPayment, updateRefundStatus } from "@/server/payments/refund";

// How long a refund may stay "being asked" before we assume the server stopped half-way.
export const STUCK_AFTER_MINUTES = 10;
// Small batches, so one run always fits in a serverless function's time.
const BATCH = 20;

export type RefundJobReport = { flagged: number; started: number; checked: number; refunded: number };

// Run by the cron (every few minutes). Each part is safe to run twice:
//   1. a refund stuck in REQUESTING (the server stopped mid-way) goes to an admin, never resent;
//   2. money that bought no seat but has no refund yet (the instant refund failed) is refunded;
//   3. accepted refunds are checked with SSLCommerz until it says "refunded".
export async function runRefundJobs(now = new Date()): Promise<RefundJobReport> {
  const report: RefundJobReport = { flagged: 0, started: 0, checked: 0, refunded: 0 };

  const stuck = await db.payment.updateMany({
    where: { refundStatus: "REQUESTING", refundRequestedAt: { lt: new Date(now.getTime() - STUCK_AFTER_MINUTES * 60_000) } },
    data: {
      refundStatus: "NEEDS_REVIEW",
      refundNote: "No answer from SSLCommerz was recorded for this refund. Check it in the SSLCommerz panel before sending it again.",
    },
  });
  report.flagged = stuck.count;

  const unpaidBack = await db.payment.findMany({
    where: { status: "PAID_NO_SEAT", refundStatus: null },
    orderBy: { paidAt: "asc" },
    take: BATCH,
    select: { id: true },
  });
  for (const payment of unpaidBack) {
    const outcome = await refundPayment(payment.id, "Paid after the seat was gone", ["PAID_NO_SEAT"], now);
    if (outcome === "PROCESSING" || outcome === "NEEDS_REVIEW") {
      report.started++;
      emailRefundStarted(payment.id, "late-payment");
    }
  }

  const processing = await db.payment.findMany({
    where: { refundStatus: "PROCESSING", refundRefId: { not: null } },
    orderBy: { refundRequestedAt: "asc" },
    take: BATCH,
    select: { id: true, refundRefId: true },
  });
  for (const payment of processing) {
    report.checked++;
    if ((await updateRefundStatus(payment.id, payment.refundRefId!, now)) === "REFUNDED") report.refunded++;
  }
  return report;
}
