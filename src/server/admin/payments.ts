import "server-only";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";
import { lockClass } from "@/server/booking/seats";
import { giveSeat } from "@/server/payments/confirm";
import { emailRefundStarted } from "@/server/payments/notify";
import { refundPayment, type RefundOutcome } from "@/server/payments/refund";

// Payments a person must look at. Everything else about money runs by itself.
//  - RISKY: SSLCommerz's fraud check flagged it, so no seat was given. Accept or refund.
//  - Refund NEEDS_REVIEW: we don't know if the money went back. Check the SSLCommerz panel,
//    then mark it refunded or send it again. It is never sent again by itself, because
//    SSLCommerz accepts the same refund id twice (found in the sandbox).
//  - Refund FAILED on money that bought no seat: SSLCommerz said no; send it again.
const TO_CHECK = {
  OR: [
    { status: "RISKY" as const, refundStatus: null },
    { refundStatus: "NEEDS_REVIEW" as const },
    { refundStatus: "FAILED" as const, status: { in: ["PAID_NO_SEAT" as const, "RISKY" as const] } },
  ],
};

export async function listPaymentsToCheck() {
  await requireRole("ADMIN");
  return db.payment.findMany({
    where: TO_CHECK,
    orderBy: { paidAt: "asc" },
    take: 100,
    select: {
      id: true,
      tranId: true,
      amountBdt: true,
      status: true,
      paidAt: true,
      refundStatus: true,
      refundNote: true,
      refundTransId: true,
      refundRefId: true,
      booking: {
        select: {
          status: true,
          student: { select: { name: true } },
          class: { select: { title: true, startsAt: true } },
        },
      },
    },
  });
}

export async function countPaymentsToCheck() {
  await requireRole("ADMIN");
  return db.payment.count({ where: TO_CHECK });
}

export type PaymentDecision = "accept" | "refund" | "mark-refunded" | "send-again";

// What the admin is told after a decision that went through (shown on the page afterwards).
export const PAYMENT_DONE = {
  accepted: "Payment accepted. The student's seat is booked.",
  "no-seat": "There was no seat left, so the payment is being refunded instead.",
  "refund-started": "SSLCommerz accepted the refund. It shows as refunded once SSLCommerz finishes it.",
  "already-refunded": "This payment is already refunded.",
  "marked-refunded": "Marked as refunded.",
} as const;
export type PaymentDone = keyof typeof PAYMENT_DONE;

export type PaymentDecisionResult = { ok: true; done: PaymentDone } | { ok: false; message: string };

const CHANGED: PaymentDecisionResult = { ok: false, message: "This payment was handled already. Reload the page." };

const AFTER_REFUND: Record<RefundOutcome, PaymentDecisionResult> = {
  PROCESSING: { ok: true, done: "refund-started" },
  REFUNDED: { ok: true, done: "already-refunded" },
  FAILED: { ok: false, message: "SSLCommerz refused the refund. Its reason is shown on the payment." },
  NEEDS_REVIEW: { ok: false, message: "SSLCommerz's answer was unclear. Check the SSLCommerz panel." },
  IN_PROGRESS: { ok: false, message: "This refund is being sent right now. Reload the page in a minute." },
  NOT_REFUNDABLE: CHANGED,
  NOT_CONFIGURED: { ok: false, message: "Payments are not configured on the server." },
};

export async function decidePayment(paymentId: string, decision: PaymentDecision, now = new Date()): Promise<PaymentDecisionResult> {
  await requireRole("ADMIN");
  switch (decision) {
    case "accept":
      return acceptRisky(paymentId, now);
    case "refund":
      return AFTER_REFUND[await refundPayment(paymentId, "Payment declined after a check", ["RISKY"], now)];
    case "mark-refunded":
      return markRefunded(paymentId, now);
    case "send-again":
      return sendAgain(paymentId, now);
  }
}

// The admin trusts a risky payment: it is treated as a normal payment arriving now, under the
// class lock. If the seat is gone meanwhile, the money goes back instead.
async function acceptRisky(paymentId: string, now: Date): Promise<PaymentDecisionResult> {
  const outcome = await db.$transaction(async (tx) => {
    const first = await tx.payment.findUnique({ where: { id: paymentId }, select: { booking: { select: { classId: true } } } });
    if (!first) return "CHANGED";
    await lockClass(tx, first.booking.classId);
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      select: {
        status: true,
        refundStatus: true,
        booking: {
          select: {
            id: true,
            status: true,
            holdExpiresAt: true,
            studentId: true,
            classId: true,
            class: { select: { startsAt: true, capacity: true } },
          },
        },
      },
    });
    if (!payment || payment.status !== "RISKY" || payment.refundStatus !== null) return "CHANGED";
    const seated = await giveSeat(tx, payment.booking, now);
    await tx.payment.update({
      where: { id: paymentId },
      data: { status: seated ? "PAID" : "PAID_NO_SEAT" },
      select: { id: true },
    });
    return seated ? "CONFIRMED" : "NO_SEAT";
  });
  if (outcome === "CHANGED") return CHANGED;
  if (outcome === "CONFIRMED") return { ok: true, done: "accepted" };
  // The payment is recorded as "paid, no seat" either way; if the refund needs a person, it
  // stays on this page.
  const refund = await refundPayment(paymentId, "Paid after the seat was gone", ["PAID_NO_SEAT"], now);
  if (refund === "PROCESSING" || refund === "NEEDS_REVIEW") emailRefundStarted(paymentId, "late-payment");
  return { ok: true, done: "no-seat" };
}

// After checking the SSLCommerz panel: the money did go back.
async function markRefunded(paymentId: string, now: Date): Promise<PaymentDecisionResult> {
  const { count } = await db.payment.updateMany({
    where: { id: paymentId, refundStatus: "NEEDS_REVIEW" },
    data: { refundStatus: "REFUNDED", refundedAt: now, refundNote: "Marked as refunded by an admin after checking SSLCommerz." },
  });
  return count === 1 ? { ok: true, done: "marked-refunded" } : CHANGED;
}

// After checking the SSLCommerz panel: no refund is there, so it is sent again, with the same
// refund_trans_id. Never for the payment of a booking that still has its seat.
async function sendAgain(paymentId: string, now: Date): Promise<PaymentDecisionResult> {
  const { count } = await db.payment.updateMany({
    where: {
      id: paymentId,
      refundStatus: { in: ["NEEDS_REVIEW", "FAILED"] },
      NOT: { status: "PAID", booking: { status: "CONFIRMED" } },
    },
    data: { refundStatus: "FAILED" }, // "not refunded": the next step may send it
  });
  if (count !== 1) return CHANGED;
  return AFTER_REFUND[await refundPayment(paymentId, "Refund sent again after a check", ["PAID", "PAID_NO_SEAT", "RISKY"], now)];
}
