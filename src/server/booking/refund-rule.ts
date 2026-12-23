import "server-only";
import type { Role } from "@/generated/prisma/enums";

export const FULL_REFUND_HOURS = 24;

// Did the tutor change the class's time or length since this student booked? Each booking keeps
// the time the student agreed to; if the tutor changes it back, nothing is different any more.
export function timeChanged(
  booking: { agreedStartsAt: Date; agreedEndsAt: Date },
  cls: { startsAt: Date; endsAt: Date },
): boolean {
  return (
    booking.agreedStartsAt.getTime() !== cls.startsAt.getTime() || booking.agreedEndsAt.getTime() !== cls.endsAt.getTime()
  );
}

// The refund rule (kept from v1): a student who cancels 24 hours or more before the start gets
// all the money back; later than that, nothing. When the tutor or an admin cancels, the
// student always gets it all back: it wasn't their choice. The same goes for a student who
// cancels because the tutor changed the time (`changed`, see timeChanged), however late.
export function refundOnCancel(by: Role, startsAt: Date, now: Date, changed: boolean): boolean {
  if (by !== "STUDENT" || changed) return true;
  return startsAt.getTime() - now.getTime() >= FULL_REFUND_HOURS * 3_600_000;
}
