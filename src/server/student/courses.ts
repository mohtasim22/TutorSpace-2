import "server-only";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";

const PAID = { status: { in: ["CONFIRMED" as const, "COMPLETED" as const] } };

// "My courses": every course where the signed-in student has paid for a class (the same rule
// as the course space itself), with what is inside and their next class in it.
export async function listMyCourseSpaces(now: Date) {
  const user = await requireRole("STUDENT");
  const courses = await db.course.findMany({
    where: { classes: { some: { bookings: { some: { studentId: user.id, ...PAID } } } } },
    orderBy: [{ status: "asc" }, { title: "asc" }],
    take: 100,
    select: {
      id: true,
      title: true,
      subject: true,
      status: true,
      tutor: { select: { displayName: true } },
      _count: {
        select: {
          materials: { where: { kind: "PDF" } },
          homework: true,
          quizzes: { where: { kind: "COURSE", publishedAt: { not: null } } },
        },
      },
      classes: {
        where: { startsAt: { gt: now }, bookings: { some: { studentId: user.id, status: "CONFIRMED" } } },
        orderBy: { startsAt: "asc" },
        take: 1,
        select: { id: true, title: true, startsAt: true, endsAt: true },
      },
    },
  });
  return courses.map(({ _count, classes, ...course }) => ({
    ...course,
    notes: _count.materials,
    homework: _count.homework,
    quizzes: _count.quizzes,
    nextClass: classes[0] ?? null,
  }));
}

// New PDFs (the last 7 days) in the student's courses, for the home page's To do.
export async function recentNotes(now: Date) {
  const user = await requireRole("STUDENT");
  return db.material.findMany({
    where: {
      kind: "PDF",
      createdAt: { gt: new Date(now.getTime() - 7 * 86_400_000) },
      course: { classes: { some: { bookings: { some: { studentId: user.id, ...PAID } } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 4,
    select: { id: true, title: true, courseId: true, course: { select: { title: true } } },
  });
}
