import "server-only";
import { db } from "@/lib/db";
import { addDays } from "@/lib/time";
import { requireRole } from "@/server/auth/session";

// A student's week: the classes they have paid for, and seats held right now.
export async function studentWeek(start: Date, now: Date) {
  const user = await requireRole("STUDENT");
  const rows = await db.booking.findMany({
    where: {
      studentId: user.id,
      class: { startsAt: { gte: start, lt: addDays(start, 7) } },
      OR: [{ status: { in: ["CONFIRMED", "COMPLETED"] } }, { status: "HELD", holdExpiresAt: { gt: now } }],
    },
    orderBy: { class: { startsAt: "asc" } },
    select: {
      id: true,
      status: true,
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
    },
  });
  return rows.map((row) => ({ ...row.class, bookingStatus: row.status }));
}

// A tutor's week: their own classes, with who has paid and how many seats are held.
export async function tutorWeek(start: Date, now: Date) {
  const user = await requireRole("TUTOR");
  const rows = await db.classSlot.findMany({
    where: { tutor: { userId: user.id }, startsAt: { gte: start, lt: addDays(start, 7) } },
    orderBy: { startsAt: "asc" },
    select: {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      capacity: true,
      course: { select: { id: true, title: true } },
      bookings: {
        where: { OR: [{ status: { in: ["CONFIRMED", "COMPLETED"] } }, { status: "HELD", holdExpiresAt: { gt: now } }] },
        orderBy: { createdAt: "asc" },
        select: { status: true, student: { select: { name: true } } },
      },
    },
  });
  return rows.map(({ bookings, ...row }) => ({
    ...row,
    students: bookings.filter((b) => b.status !== "HELD").map((b) => b.student.name),
    held: bookings.filter((b) => b.status === "HELD").length,
  }));
}
