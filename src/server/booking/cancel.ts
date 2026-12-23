import "server-only";
import type { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/server/auth/session";
import { refundOnCancel, timeChanged } from "@/server/booking/refund-rule";
import { lockClass } from "@/server/booking/seats";
import { hasStarted } from "@/server/classes/rules";
import { emailRefundStarted } from "@/server/payments/notify";
import { claimRefund, recordRefund, sendRefund, type RefundClaim } from "@/server/payments/refund";
import { paymentConfig } from "@/server/payments/sslcommerz";

export type CancelResult =
  | { ok: true; refund: "none" | "processing" | "review"; classId: string; by: Role }
  | { ok: false; message: string };

const NOT_FOUND: CancelResult = { ok: false, message: "Booking not found." };
const STARTED: CancelResult = { ok: false, message: "This class has started, so the booking can't be cancelled." };
const NOT_ACTIVE: CancelResult = { ok: false, message: "This booking isn't active any more." };
const TERMS_CHANGED: CancelResult = {
  ok: false,
  message: "The refund terms for this booking changed since you opened the page (they depend on how long is left before the class, and on whether the tutor changed its time). Refresh, look again and confirm.",
};
const BUSY: CancelResult = { ok: false, message: "This booking is already being cancelled. Refresh the page in a minute." };
const UNAVAILABLE: CancelResult = { ok: false, message: "Refunds aren't available right now, so the booking hasn't changed. Please try again later." };
const REFUSED: CancelResult = {
  ok: false,
  message: "SSLCommerz couldn't start the refund, so the booking hasn't changed. Please try again in a few minutes.",
};

type Step = { done: CancelResult } | { send: Extract<RefundClaim, { kind: "send" }>; classId: string };

// THE one way to cancel a booking, for the student, the class's tutor and an admin. The role
// comes from the session, never from the form. `expectRefund` is what the student was shown
// ("refund" or "no refund"); if that is no longer true (the 24-hour line was crossed, or the
// tutor changed the class's time), nothing happens and the student is asked again, so nobody loses money they were told they'd get back.
//
// Order: (1) under the class lock, check and claim the refund; (2) refund at SSLCommerz;
// (3) only then mark the booking cancelled. If SSLCommerz clearly says no, the booking stays,
// so the student keeps the seat and can try again.
export async function cancelBooking(bookingId: string, expectRefund: boolean | null, now = new Date()): Promise<CancelResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "ACTIVE") return { ok: false, message: "Please sign in again." };
  const role = user.role as Role;
  const cancelled = { status: "CANCELLED" as const, cancelledAt: now, cancelledBy: role };

  const step: Step = await db.$transaction(async (tx) => {
    const first = await tx.booking.findUnique({ where: { id: bookingId }, select: { classId: true } });
    if (!first) return { done: NOT_FOUND };
    // The same lock as booking and paying, so a cancel can't cross a payment half-way.
    await lockClass(tx, first.classId);
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        status: true,
        studentId: true,
        agreedStartsAt: true,
        agreedEndsAt: true,
        class: { select: { startsAt: true, endsAt: true, tutor: { select: { userId: true } } } },
        payments: { where: { status: "PAID" }, select: { id: true }, take: 1 },
      },
    });
    const allowed =
      role === "ADMIN" ||
      (role === "STUDENT" && booking?.studentId === user.id) ||
      (role === "TUTOR" && booking?.class.tutor.userId === user.id);
    if (!booking || !allowed) return { done: NOT_FOUND };
    if (hasStarted(booking.class.startsAt, now)) return { done: STARTED };

    const cancel = async (refund: "none" | "processing" | "review"): Promise<Step> => {
      await tx.booking.updateMany({ where: { id: bookingId, status: { in: ["HELD", "CONFIRMED"] } }, data: cancelled });
      return { done: { ok: true, refund, classId: first.classId, by: role } };
    };
    // Not paid yet: the seat is simply given back. (A payment still on its way will find the
    // booking cancelled and be refunded automatically.)
    if (booking.status === "HELD") return cancel("none");
    if (booking.status !== "CONFIRMED") return { done: NOT_ACTIVE };

    const refund = refundOnCancel(role, booking.class.startsAt, now, timeChanged(booking, booking.class));
    if (role === "STUDENT" && expectRefund !== refund) return { done: TERMS_CHANGED };
    const paid = booking.payments[0];
    if (!refund || !paid) return cancel("none");
    if (!paymentConfig()) return { done: UNAVAILABLE };

    const claim = await claimRefund(tx, paid.id, ["PAID"], now);
    if (claim.kind === "send") return { send: claim, classId: first.classId };
    // Accepted on an earlier try whose booking change was lost: just finish the cancel.
    if (claim.kind === "check") return cancel("processing");
    if (claim.outcome === "IN_PROGRESS") return { done: BUSY };
    if (claim.outcome === "REFUNDED") return cancel("processing");
    return cancel("review");
  });
  if ("done" in step) return step.done;

  // (2) Money first: SSLCommerz is asked outside the transaction (it can take seconds).
  const answer = await sendRefund(step.send, "Booking cancelled");
  // (3) Then the database.
  const classId = step.classId;
  const result = await db.$transaction(async (tx): Promise<CancelResult> => {
    const status = await recordRefund(tx, step.send.paymentId, answer);
    if (status === "FAILED") return REFUSED;
    // Accepted, or unclear (an admin will check): either way the student asked to leave.
    await tx.booking.updateMany({ where: { id: bookingId, status: "CONFIRMED" }, data: cancelled });
    return { ok: true, refund: status === "PROCESSING" ? "processing" : "review", classId, by: role };
  });
  if (result.ok && role !== "STUDENT") {
    emailRefundStarted(step.send.paymentId, role === "TUTOR" ? "cancelled-by-tutor" : "cancelled-by-admin");
  }
  return result;
}
