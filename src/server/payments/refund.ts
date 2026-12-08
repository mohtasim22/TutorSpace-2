import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { PaymentStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { checkRefund, paymentConfig, startRefund, type RefundStart } from "@/server/payments/sslcommerz";

// THE one place money goes back. Every refund (a cancelled booking, a payment that bought no
// seat, a risky payment an admin turns down) runs these three steps:
//   1. claim:  under a lock on the payment row, save its fixed refund_trans_id and mark it
//              REQUESTING, so two callers can't both send it;
//   2. send:   ask SSLCommerz (outside any database transaction, as it may take seconds);
//   3. record: write down what SSLCommerz said.
// Money first, database second: a booking is only changed after SSLCommerz has answered.
//
// SSLCommerz accepts the same refund_trans_id twice (found in the sandbox), so a retry is only
// safe when we KNOW the first try did nothing (a clear "no"). If we don't know, an admin looks.

export type RefundOutcome =
  | "PROCESSING" // SSLCommerz accepted it; the money is on its way
  | "REFUNDED" // done
  | "FAILED" // SSLCommerz clearly said no; nothing was refunded
  | "NEEDS_REVIEW" // unclear: an admin checks it in the SSLCommerz panel
  | "IN_PROGRESS" // someone else is sending this refund right now
  | "NOT_REFUNDABLE" // not a paid payment
  | "NOT_CONFIGURED";

export function newRefundTransId(): string {
  return "RF" + randomBytes(13).toString("hex"); // 28 characters (SSLCommerz allows 30)
}

export type RefundClaim =
  | { kind: "send"; paymentId: string; refundTransId: string; bankTranId: string; amountBdt: number }
  | { kind: "check"; paymentId: string; refundRefId: string } // already accepted earlier: only ask how it's going
  | { kind: "stop"; outcome: RefundOutcome };

// Which payments each kind of refund may touch: a cancel refunds the PAID payment of its
// booking; the other refunds only money that bought no seat. So no caller can refund the
// payment of a booking that is still confirmed by mistake.
export type RefundableStatus = Extract<PaymentStatus, "PAID" | "PAID_NO_SEAT" | "RISKY">;

// Step 1. Runs inside the caller's transaction (a cancel also changes the booking in it).
export async function claimRefund(
  tx: Prisma.TransactionClient,
  paymentId: string,
  from: RefundableStatus[],
  now: Date,
): Promise<RefundClaim> {
  await tx.$queryRaw`SELECT id FROM "payment" WHERE id = ${paymentId} FOR UPDATE`;
  const payment = await tx.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      status: true,
      amountBdt: true,
      bankTranId: true,
      refundTransId: true,
      refundRefId: true,
      refundStatus: true,
    },
  });
  if (!payment || !(from as PaymentStatus[]).includes(payment.status)) return { kind: "stop", outcome: "NOT_REFUNDABLE" };
  if (!payment.bankTranId && payment.refundStatus === null) {
    // SSLCommerz gave no bank transaction id, so the refund API can't name the payment.
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        refundTransId: newRefundTransId(),
        refundStatus: "NEEDS_REVIEW",
        refundRequestedAt: now,
        refundNote: "SSLCommerz gave no bank transaction id, so this refund must be made in the SSLCommerz panel.",
      },
      select: { id: true },
    });
    return { kind: "stop", outcome: "NEEDS_REVIEW" };
  }

  switch (payment.refundStatus) {
    case "REFUNDED":
      return { kind: "stop", outcome: "REFUNDED" };
    case "PROCESSING":
      // A refund id from SSLCommerz means it was accepted: never send it again, only ask.
      return payment.refundRefId
        ? { kind: "check", paymentId, refundRefId: payment.refundRefId }
        : { kind: "stop", outcome: "NEEDS_REVIEW" };
    case "REQUESTING":
      return { kind: "stop", outcome: "IN_PROGRESS" };
    case "NEEDS_REVIEW":
      return { kind: "stop", outcome: "NEEDS_REVIEW" };
    case "FAILED":
    case null:
      break; // never sent, or clearly refused: safe to send
  }
  if (!payment.bankTranId) return { kind: "stop", outcome: "NEEDS_REVIEW" };

  // The id is made once and kept for every later try of this payment's refund.
  const refundTransId = payment.refundTransId ?? newRefundTransId();
  await tx.payment.update({
    where: { id: paymentId },
    data: { refundTransId, refundStatus: "REQUESTING", refundRequestedAt: now, refundNote: null },
    select: { id: true },
  });
  return { kind: "send", paymentId, refundTransId, bankTranId: payment.bankTranId, amountBdt: payment.amountBdt };
}

// Step 2.
export async function sendRefund(claim: Extract<RefundClaim, { kind: "send" }>, remarks: string): Promise<RefundStart> {
  const config = paymentConfig();
  if (!config) return { kind: "unclear", reason: "Payments are not configured on the server." };
  return startRefund(config, {
    bankTranId: claim.bankTranId,
    refundTransId: claim.refundTransId,
    amountBdt: claim.amountBdt,
    remarks,
  });
}

// Step 3. Only a payment still REQUESTING is changed (written into the update itself).
export async function recordRefund(
  tx: Prisma.TransactionClient,
  paymentId: string,
  answer: RefundStart,
): Promise<"PROCESSING" | "FAILED" | "NEEDS_REVIEW"> {
  const data =
    answer.kind === "accepted"
      ? { refundStatus: "PROCESSING" as const, refundRefId: answer.refundRefId, refundNote: null }
      : answer.kind === "refused"
        ? { refundStatus: "FAILED" as const, refundNote: answer.reason }
        : {
            refundStatus: "NEEDS_REVIEW" as const,
            refundNote: `${answer.reason} Check this refund in the SSLCommerz panel before sending it again.`,
          };
  await tx.payment.updateMany({ where: { id: paymentId, refundStatus: "REQUESTING" }, data });
  return data.refundStatus;
}

// Asks SSLCommerz how an accepted refund is going, and writes down a final answer.
export async function updateRefundStatus(paymentId: string, refundRefId: string, now = new Date()): Promise<RefundOutcome> {
  const config = paymentConfig();
  if (!config) return "NOT_CONFIGURED";
  const answer = await checkRefund(config, refundRefId);
  if (answer.kind === "refunded") {
    await db.payment.updateMany({
      where: { id: paymentId, refundStatus: "PROCESSING" },
      data: { refundStatus: "REFUNDED", refundedAt: now },
    });
    return "REFUNDED";
  }
  if (answer.kind === "stopped") {
    await db.payment.updateMany({
      where: { id: paymentId, refundStatus: "PROCESSING" },
      data: { refundStatus: "NEEDS_REVIEW", refundNote: answer.reason },
    });
    return "NEEDS_REVIEW";
  }
  // Still going, or no clear answer this time: asking again later is harmless.
  return "PROCESSING";
}

// The three steps for a refund that changes nothing else (a payment that bought no seat, or a
// risky one turned down). A cancel uses the steps itself, to change the booking with them.
export async function refundPayment(
  paymentId: string,
  remarks: string,
  from: RefundableStatus[] = ["PAID_NO_SEAT", "RISKY"],
  now = new Date(),
): Promise<RefundOutcome> {
  if (!paymentConfig()) return "NOT_CONFIGURED";
  const claim = await db.$transaction((tx) => claimRefund(tx, paymentId, from, now));
  if (claim.kind === "stop") return claim.outcome;
  if (claim.kind === "check") return updateRefundStatus(paymentId, claim.refundRefId, now);
  const answer = await sendRefund(claim, remarks);
  return db.$transaction((tx) => recordRefund(tx, paymentId, answer));
}
