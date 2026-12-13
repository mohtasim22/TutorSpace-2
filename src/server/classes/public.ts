import "server-only";
import { db } from "@/lib/db";
import { seatsTaken } from "@/server/booking/seats";
import { LISTED_TUTOR } from "@/server/tutors/rules";

// One class's public page. The same rules as the tutor's public page: only an approved
// tutor's class, in an active course, that hasn't started; only public fields.
export async function getPublicClass(id: string, now: Date) {
  const found = await db.classSlot.findFirst({
    where: { id, startsAt: { gt: now }, course: { status: "ACTIVE" }, tutor: LISTED_TUTOR },
    select: {
      id: true,
      title: true,
      description: true,
      startsAt: true,
      endsAt: true,
      capacity: true,
      priceBdt: true,
      course: { select: { title: true, subject: true } },
      tutor: { select: { id: true, displayName: true } },
    },
  });
  if (!found) return null;
  const taken = await seatsTaken(db, id, now);
  return { ...found, seatsLeft: Math.max(0, found.capacity - taken) };
}
