import "server-only";
import type { CourseStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";

export const COURSES_LIMIT = 50;
const ACTIVE_SEAT = { status: { in: ["HELD" as const, "CONFIRMED" as const] } };

// Every course for the admin (active first, newest first), with its tutor and what is coming up.
export async function listCoursesForAdmin(q: string, status: CourseStatus | null, now: Date) {
  await requireRole("ADMIN");
  const contains = { contains: q, mode: "insensitive" } as const;
  const courses = await db.course.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(q ? { OR: [{ title: contains }, { tutor: { displayName: contains } }] } : {}),
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: COURSES_LIMIT,
    select: {
      id: true,
      title: true,
      subject: true,
      status: true,
      tutor: { select: { displayName: true, user: { select: { id: true, status: true } } } },
      _count: { select: { classes: { where: { startsAt: { gt: now } } } } },
    },
  });
  return courses.map(({ _count, ...c }) => ({ ...c, upcomingClasses: _count.classes }));
}

// One course: its classes (still to come first, then the latest past ones) and their seats.
export async function getCourseForAdmin(id: string, now: Date) {
  await requireRole("ADMIN");
  const course = await db.course.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      subject: true,
      status: true,
      tutor: { select: { displayName: true, user: { select: { id: true, status: true } } } },
    },
  });
  if (!course) return null;
  const classSelect = {
    id: true,
    title: true,
    startsAt: true,
    endsAt: true,
    capacity: true,
    _count: { select: { bookings: { where: ACTIVE_SEAT } } },
  } as const;
  const [upcoming, past] = await Promise.all([
    db.classSlot.findMany({ where: { courseId: id, startsAt: { gt: now } }, orderBy: { startsAt: "asc" }, take: 30, select: classSelect }),
    db.classSlot.findMany({ where: { courseId: id, startsAt: { lte: now } }, orderBy: { startsAt: "desc" }, take: 10, select: classSelect }),
  ]);
  const seats = (rows: typeof upcoming) => rows.map(({ _count, ...c }) => ({ ...c, taken: _count.bookings }));
  return { course, upcoming: seats(upcoming), past: seats(past) };
}

// One class's bookings for the admin, with the paid amount, so a booking can be cancelled with a
// full refund (cancelBooking: an admin's cancel is always refunded).
export async function getClassForAdmin(id: string) {
  await requireRole("ADMIN");
  return db.classSlot.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      capacity: true,
      course: { select: { id: true, title: true } },
      tutor: { select: { displayName: true } },
      bookings: {
        where: { status: { in: ["HELD", "CONFIRMED", "COMPLETED", "CANCELLED"] } },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          status: true,
          priceBdt: true,
          cancelledBy: true,
          student: { select: { name: true } },
          payments: { where: { status: "PAID" }, select: { refundStatus: true }, take: 1 },
        },
      },
    },
  });
}

export type CourseStatusResult = { ok: true; courseId: string } | { ok: false; message: string };

// The admin archives a course (hidden from students, no new classes) or restores it. Bookings
// already made stay as they are; cancel them on the class's page if needed.
export async function setCourseStatusByAdmin(courseId: string, status: unknown): Promise<CourseStatusResult> {
  await requireRole("ADMIN");
  if (status !== "ACTIVE" && status !== "ARCHIVED") return { ok: false, message: "Reload the page and try again." };
  const { count } = await db.course.updateMany({ where: { id: courseId }, data: { status } });
  return count === 1 ? { ok: true, courseId } : { ok: false, message: "That course wasn't found." };
}
