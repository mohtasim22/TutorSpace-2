import "server-only";
import { db } from "@/lib/db";
import { addDays } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { seatTaking } from "@/server/booking/seats";

// The tutor's home page: their classes in the next 7 days (the first one is "your next
// class"), work waiting for a grade, and recent "Report a problem" notes on class quizzes.
export async function tutorHome(now: Date) {
  const user = await requireRole("TUTOR");
  const mine = { tutor: { userId: user.id } };
  const [classes, toGrade, reports] = await Promise.all([
    db.classSlot.findMany({
      // Still running counts too: the room stays open until 15 minutes after the end.
      where: { ...mine, endsAt: { gt: new Date(now.getTime() - 15 * 60_000) }, startsAt: { lt: addDays(now, 7) } },
      orderBy: { startsAt: "asc" },
      take: 20,
      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        capacity: true,
        course: { select: { id: true, title: true } },
        _count: { select: { bookings: { where: seatTaking(now) } } },
      },
    }),
    db.homework.findMany({
      where: { course: mine, submissions: { some: { gradedAt: null } } },
      orderBy: { dueAt: "asc" },
      take: 5,
      select: {
        id: true,
        title: true,
        courseId: true,
        course: { select: { title: true } },
        _count: { select: { submissions: { where: { gradedAt: null } } } },
      },
    }),
    db.quizReport.findMany({
      where: { quiz: { kind: "COURSE", course: mine }, createdAt: { gt: addDays(now, -14) } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        questionNumber: true,
        quiz: { select: { title: true, courseId: true, materialId: true } },
      },
    }),
  ]);
  return {
    classes: classes.map(({ _count, ...c }) => ({ ...c, taken: _count.bookings })),
    toGrade: toGrade.map(({ _count, ...h }) => ({ ...h, waiting: _count.submissions })),
    reports,
  };
}
