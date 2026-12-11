import "server-only";
import type { BookingStatus, Role, UserStatus } from "@/generated/prisma/enums";
import { closesAt, liveWindow, opensAt } from "@/lib/live-window";
import { formatClock, formatDay } from "@/lib/time";

// How long an admin's pass lasts when they join outside the class's own time (admins have
// no time limit, but a video pass still needs an end).
export const ADMIN_PASS_MS = 2 * 60 * 60_000;

export type LiveFacts = {
  user: { id: string; role: Role; status: UserStatus } | null;
  cls: { startsAt: Date; endsAt: Date; tutorUserId: string } | null;
  // The student's booking for this class (the one that counts, see pickBooking); null if none.
  bookingStatus: BookingStatus | null;
};

export type LiveDecision =
  | { ok: true; isOwner: boolean; passEndsAt: Date }
  | { ok: false; message: string };

const no = (message: string): LiveDecision => ({ ok: false, message });

// THE rule for entering a live class: who, and when. Pure (facts in, decision out), so every
// role, booking state and moment can be tested without a database. Both the video room and
// the whiteboard are opened only after this says yes, so they always agree.
//
// Order: who you are, then your right to this class, then the time. Every "no" is a sentence
// the page shows as it is.
export function decideLiveAccess(facts: LiveFacts, now: Date): LiveDecision {
  const { user, cls } = facts;
  if (!user) return no("Please sign in to join this class.");
  if (user.status !== "ACTIVE") return no("Your account is suspended, so you can't join classes.");
  if (!cls) return no("This class doesn't exist.");

  const classPassEnds = closesAt(cls.endsAt);

  if (user.role === "ADMIN") {
    // Staff, not participants: any class, any time. Their pass lasts at least 2 hours from now.
    const adminEnds = new Date(Math.max(classPassEnds.getTime(), now.getTime() + ADMIN_PASS_MS));
    return { ok: true, isOwner: true, passEndsAt: adminEnds };
  }

  let isOwner = false;
  if (user.role === "TUTOR") {
    if (cls.tutorUserId !== user.id) return no("This is not your class.");
    isOwner = true;
  } else {
    // A student: only a paid seat counts (CONFIRMED is only ever set after SSLCommerz's
    // Validation API said the payment is valid).
    switch (facts.bookingStatus) {
      case null:
        return no("You haven't booked this class.");
      case "HELD":
        return no("Your seat is held but not paid yet. Pay for it to join the class.");
      case "EXPIRED":
        return no("Your seat hold ran out before it was paid, so you don't have a seat in this class.");
      case "CANCELLED":
        return no("Your booking for this class was cancelled.");
      case "CONFIRMED":
      case "COMPLETED":
        break;
    }
  }

  const window = liveWindow(cls, now);
  if (window === "before") {
    const opens = opensAt(cls.startsAt);
    const sameDay = formatDay(opens) === formatDay(now);
    return no(`This class opens at ${formatClock(opens)}${sameDay ? "" : ` on ${formatDay(opens)}`}, 15 minutes before it starts.`);
  }
  if (window === "ended") return no("This class has ended.");
  return { ok: true, isOwner, passEndsAt: classPassEnds };
}

// A student can have several bookings for one class over time (one cancelled, then a new
// one). The one that counts: a paid one if there is one, then a held one, else the most
// recent (so the message talks about the booking the student remembers).
const RANK: Partial<Record<BookingStatus, number>> = { CONFIRMED: 0, COMPLETED: 1, HELD: 2 };

export function pickBooking(bookings: { status: BookingStatus; createdAt: Date }[]): BookingStatus | null {
  if (bookings.length === 0) return null;
  const rank = (status: BookingStatus) => RANK[status] ?? 9;
  const sorted = [...bookings].sort(
    (a, b) => rank(a.status) - rank(b.status) || b.createdAt.getTime() - a.createdAt.getTime(),
  );
  return sorted[0].status;
}
