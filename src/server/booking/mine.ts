import "server-only";
import type { BookingStatus, PaymentStatus, RefundStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";
import { refundOnCancel, timeChanged } from "@/server/booking/refund-rule";

// One word for where a student's booking stands, worked out from the booking, its payments
// and the clock. Used for the badge on "My classes".
export type BookingState =
  | "booked"
  | "finished"
  | "held"
  | "expired"
  | "cancelled"
  | "refund-due" // paid, but no seat: the refund hasn't started yet
  | "refund-processing" // SSLCommerz is returning the money
  | "refunded"
  | "refund-review" // an admin is checking the refund
  | "in-review"; // SSLCommerz flagged the payment: an admin decides

type StatePayment = { status: PaymentStatus; refundStatus: RefundStatus | null };

export function bookingState(
  booking: { status: BookingStatus; holdExpiresAt: Date; class: { endsAt: Date }; payments: StatePayment[] },
  now: Date,
): BookingState {
  if (booking.status === "CONFIRMED" || booking.status === "COMPLETED") {
    return booking.class.endsAt > now ? "booked" : "finished";
  }
  // Money that is coming back is always shown, so the student can follow it.
  const refunds = booking.payments.map((p) => p.refundStatus);
  if (refunds.includes("NEEDS_REVIEW")) return "refund-review";
  if (refunds.includes("REQUESTING") || refunds.includes("PROCESSING")) return "refund-processing";
  if (booking.payments.some((p) => p.status === "PAID_NO_SEAT" && p.refundStatus !== "REFUNDED")) return "refund-due";
  if (booking.payments.some((p) => p.status === "RISKY" && p.refundStatus === null)) return "in-review";
  if (refunds.includes("REFUNDED")) return "refunded";
  if (booking.status === "CANCELLED") return "cancelled";
  if (booking.status === "HELD" && booking.holdExpiresAt > now) return "held";
  return "expired";
}

// The signed-in student's bookings, soonest class first: "upcoming" (booked and not over, or
// a seat held right now) and "past and other". Plain expired holds are left out: they are
// only a seat that was never paid for.
export async function listMyBookings(now: Date) {
  const user = await requireRole("STUDENT");
  const rows = await db.booking.findMany({
    where: { studentId: user.id },
    orderBy: { class: { startsAt: "asc" } },
    take: 200,
    select: {
      id: true,
      status: true,
      holdExpiresAt: true,
      priceBdt: true,
      agreedStartsAt: true,
      agreedEndsAt: true,
      class: {
        select: {
          id: true,
          title: true,
          startsAt: true,
          endsAt: true,
          course: { select: { id: true, title: true } },
          tutor: { select: { displayName: true } },
        },
      },
      payments: { select: { status: true, refundStatus: true, amountBdt: true } },
      review: { select: { rating: true } },
    },
  });
  const withState = rows.map((row) => {
    const state = bookingState(row, now);
    // What cancelling would mean, worked out on the server and shown BEFORE the student confirms.
    const canCancel = (state === "booked" || state === "held") && row.class.startsAt > now;
    const changed = canCancel && timeChanged(row, row.class);
    const refundIfCancelled = state === "booked" && refundOnCancel("STUDENT", row.class.startsAt, now, changed);
    // The money on its way back (for the refund badges).
    const refundBdt = row.payments.find((p) => p.refundStatus !== null || p.status === "PAID_NO_SEAT")?.amountBdt ?? null;
    return { ...row, state, canCancel, timeChanged: changed, refundIfCancelled, refundBdt };
  });
  return {
    upcoming: withState.filter((b) => b.state === "booked" || b.state === "held"),
    other: withState.filter((b) => b.state !== "booked" && b.state !== "held" && b.state !== "expired").reverse(),
  };
}
