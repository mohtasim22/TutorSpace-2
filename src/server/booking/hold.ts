import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { lockClass, seatsTaken } from "@/server/booking/seats";
import { hasStarted } from "@/server/classes/rules";
import { LISTED_TUTOR } from "@/server/tutors/rules";

// How long a seat is kept while the student pays.
export const HOLD_MINUTES = 15;

export type HoldResult =
  | { ok: true; bookingId: string; holdExpiresAt: Date }
  | { ok: false; reason: "NOT_FOUND" | "STARTED" | "FULL" | "ALREADY_BOOKED" };

// Holds one seat for a student. It must run inside a transaction (`tx`): the class row is
// locked first, so two students asking for the last seat at the same moment take turns,
// and the second one counts again after the first has finished.
export async function holdSeat(
  tx: Prisma.TransactionClient,
  classId: string,
  studentId: string,
  now: Date,
): Promise<HoldResult> {
  await lockClass(tx, classId);

  // Only a class the public can see: approved tutor, active course.
  const found = await tx.classSlot.findFirst({
    where: { id: classId, course: { status: "ACTIVE" }, tutor: LISTED_TUTOR },
    select: { startsAt: true, endsAt: true, capacity: true, priceBdt: true },
  });
  if (!found) return { ok: false, reason: "NOT_FOUND" };
  if (hasStarted(found.startsAt, now)) return { ok: false, reason: "STARTED" };

  // One active seat each (the database refuses a second one too).
  const mine = await tx.booking.findFirst({
    where: { classId, studentId, status: { in: ["HELD", "CONFIRMED"] } },
    select: { id: true, status: true, holdExpiresAt: true },
  });
  if (mine?.status === "CONFIRMED") return { ok: false, reason: "ALREADY_BOOKED" };
  // A hold that is still running is the same booking (a double click, or a second tab).
  if (mine && mine.holdExpiresAt > now) return { ok: true, bookingId: mine.id, holdExpiresAt: mine.holdExpiresAt };
  // The student's own hold that ran out is tidied away, so a fresh one can take its place.
  if (mine) await tx.booking.update({ where: { id: mine.id }, data: { status: "EXPIRED" }, select: { id: true } });

  if ((await seatsTaken(tx, classId, now)) >= found.capacity) return { ok: false, reason: "FULL" };

  const holdExpiresAt = new Date(now.getTime() + HOLD_MINUTES * 60_000);
  const booking = await tx.booking.create({
    // The price is copied now, so a later change to the class can't change what this student pays.
    // The time is copied too, so a later change to it gives this student a full refund.
    data: {
      classId,
      studentId,
      priceBdt: found.priceBdt,
      agreedStartsAt: found.startsAt,
      agreedEndsAt: found.endsAt,
      holdExpiresAt,
    },
    select: { id: true },
  });
  return { ok: true, bookingId: booking.id, holdExpiresAt };
}
