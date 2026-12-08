import "server-only";
import type { Role } from "@/generated/prisma/enums";

export const FULL_REFUND_HOURS = 24;

// The refund rule (kept from v1): a student who cancels 24 hours or more before the start gets
// all the money back; later than that, nothing. When the tutor or an admin cancels, the
// student always gets it all back: it wasn't their choice.
export function refundOnCancel(by: Role, startsAt: Date, now: Date): boolean {
  if (by !== "STUDENT") return true;
  return startsAt.getTime() - now.getTime() >= FULL_REFUND_HOURS * 3_600_000;
}
