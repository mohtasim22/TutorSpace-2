import "server-only";
import type { BookingStatus, PaymentStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";

// One word for where a student's booking stands, worked out from the booking, its payments
// and the clock. Used for the badge on "My classes".
export type BookingState = "booked" | "finished" | "held" | "expired" | "cancelled" | "refund-due" | "in-review";

export function bookingState(
  booking: { status: BookingStatus; holdExpiresAt: Date; class: { endsAt: Date }; payments: { status: PaymentStatus }[] },
  now: Date,
): BookingState {
  if (booking.status === "CONFIRMED" || booking.status === "COMPLETED") {
    return booking.class.endsAt > now ? "booked" : "finished";
  }
  // Money that bought no seat is shown, so the student knows it is coming back.
  if (booking.payments.some((p) => p.status === "PAID_NO_SEAT")) return "refund-due";
  if (booking.payments.some((p) => p.status === "RISKY")) return "in-review";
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
      class: {
        select: {
          id: true,
          title: true,
          startsAt: true,
          endsAt: true,
          course: { select: { title: true } },
          tutor: { select: { displayName: true } },
        },
      },
      payments: { select: { status: true } },
    },
  });
  const withState = rows.map((row) => ({ ...row, state: bookingState(row, now) }));
  return {
    upcoming: withState.filter((b) => b.state === "booked" || b.state === "held"),
    other: withState.filter((b) => b.state !== "booked" && b.state !== "held" && b.state !== "expired").reverse(),
  };
}
