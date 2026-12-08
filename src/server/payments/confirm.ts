import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { lockClass, seatsTaken } from "@/server/booking/seats";
import { hasStarted } from "@/server/classes/rules";
import { emailRefundStarted } from "@/server/payments/notify";
import { refundPayment } from "@/server/payments/refund";
import { paymentConfig, validatePayment, type Validation } from "@/server/payments/sslcommerz";

export type ConfirmOutcome =
  | "CONFIRMED" // paid, and the seat is now confirmed
  | "ALREADY_DONE" // this payment was handled before (the IPN and the browser both arrive)
  | "PAID_NO_SEAT" // real payment, but no seat to give: refunded automatically, right away
  | "RISKY" // real payment, but SSLCommerz marked it risky: not confirmed, checked by an admin
  | "NOT_PAID" // the Validation API did not say VALID / VALIDATED, or the details don't match
  | "UNKNOWN" // a tran_id we never created
  | "NOT_CONFIGURED";

export type ConfirmResult = { outcome: ConfirmOutcome; classId: string | null };

// THE one way a booking becomes paid. Both the IPN (server to server) and the browser's
// return call it. Nothing posted to us is trusted: only the val_id is taken, and SSLCommerz's
// Validation API is asked what it means. It is idempotent: whoever arrives second changes nothing.
export async function confirmPayment(valId: string, now = new Date()): Promise<ConfirmResult> {
  const config = paymentConfig();
  if (!config) return { outcome: "NOT_CONFIGURED", classId: null };
  if (!valId || valId.length > 100) return { outcome: "NOT_PAID", classId: null };

  const validation = await validatePayment(config, valId);
  if (!validation.ok) return { outcome: "NOT_PAID", classId: null };

  const payment = await db.payment.findUnique({
    where: { tranId: validation.tranId },
    select: { id: true, amountBdt: true, booking: { select: { classId: true } } },
  });
  if (!payment) return { outcome: "UNKNOWN", classId: null };
  const classId = payment.booking.classId;
  // The gateway must report exactly what we asked for, in taka.
  if (validation.currency !== "BDT" || Math.abs(validation.amount - payment.amountBdt) > 0.001) {
    console.error(`Payment ${validation.tranId}: amount or currency does not match; not confirmed.`);
    return { outcome: "NOT_PAID", classId };
  }

  const outcome = await db.$transaction((tx) => applyPayment(tx, validation, now));
  if (outcome === "PAID_NO_SEAT") {
    // Money that bought no seat goes straight back, and the student is told. If this fails
    // (SSLCommerz down), the refund job of the cron tries again; it never refunds twice.
    try {
      const refund = await refundPayment(payment.id, "Paid after the seat was gone", ["PAID_NO_SEAT"], now);
      if (refund === "PROCESSING" || refund === "NEEDS_REVIEW") emailRefundStarted(payment.id, "late-payment");
    } catch (error) {
      console.error(`Payment ${validation.tranId}: the automatic refund didn't start; the cron will retry.`, error);
    }
  }
  return { outcome, classId };
}

type Valid = Extract<Validation, { ok: true }>;

// Inside one transaction, with the class row locked (the same lock as booking a seat), so a
// payment and a booking can never both take the last seat.
export async function applyPayment(tx: Prisma.TransactionClient, validation: Valid, now: Date): Promise<ConfirmOutcome> {
  const first = await tx.payment.findUnique({
    where: { tranId: validation.tranId },
    select: { booking: { select: { classId: true } } },
  });
  if (!first) return "UNKNOWN";
  await lockClass(tx, first.booking.classId);

  // Read again under the lock: the other caller may have just finished.
  const payment = await tx.payment.findUnique({
    where: { tranId: validation.tranId },
    select: {
      id: true,
      status: true,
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
  if (!payment) return "UNKNOWN";
  if (payment.status !== "STARTED") return "ALREADY_DONE";

  const paid = { valId: validation.valId, bankTranId: validation.bankTranId, paidAt: now };
  const markPayment = (status: "PAID" | "PAID_NO_SEAT" | "RISKY") =>
    tx.payment.update({ where: { id: payment.id }, data: { status, ...paid }, select: { id: true } });

  if (validation.risky) {
    await markPayment("RISKY");
    return "RISKY";
  }

  if (await giveSeat(tx, payment.booking, now)) {
    await markPayment("PAID");
    return "CONFIRMED";
  }
  await markPayment("PAID_NO_SEAT");
  return "PAID_NO_SEAT";
}

type SeatBooking = {
  id: string;
  status: string;
  holdExpiresAt: Date;
  studentId: string;
  classId: string;
  class: { startsAt: Date; capacity: number };
};

// Can this paid booking have its seat? If so it is confirmed. The caller holds the class lock.
// Used for every valid payment, and when an admin accepts a payment SSLCommerz marked risky.
export async function giveSeat(tx: Prisma.TransactionClient, booking: SeatBooking, now: Date): Promise<boolean> {
  // Paid already (a second payment), cancelled, finished, or the class has started: the money
  // can't buy a seat. It is never used to change such a booking.
  if ((booking.status !== "HELD" && booking.status !== "EXPIRED") || hasStarted(booking.class.startsAt, now)) {
    return false;
  }

  const holdRunning = booking.status === "HELD" && booking.holdExpiresAt > now;
  if (!holdRunning) {
    // A late payment: the seat was only held for 15 minutes. Is there still room?
    const other = await tx.booking.findFirst({
      where: {
        classId: booking.classId,
        studentId: booking.studentId,
        id: { not: booking.id },
        status: { in: ["HELD", "CONFIRMED"] },
      },
      select: { id: true, status: true, holdExpiresAt: true },
    });
    if (other?.status === "CONFIRMED") return false;
    // The student booked again meanwhile and hasn't paid that hold: the paid booking takes its
    // place (a running hold hands its seat over; an expired one is only tidied).
    if (other) {
      await tx.booking.update({ where: { id: other.id }, data: { status: "EXPIRED" }, select: { id: true } });
    }
    const taken = await seatsTaken(tx, booking.classId, now);
    if (taken >= booking.class.capacity) return false;
  }

  // Only a held or expired booking may become confirmed, written into the update itself.
  const { count } = await tx.booking.updateMany({
    where: { id: booking.id, status: { in: ["HELD", "EXPIRED"] } },
    data: { status: "CONFIRMED", confirmedAt: now },
  });
  return count === 1;
}
