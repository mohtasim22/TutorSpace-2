import "server-only";
import type { Role, UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/server/auth/session";
import { decideLiveAccess, pickBooking } from "@/server/access/rules";

export type LiveClass = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  courseId: string;
  courseTitle: string;
  tutorName: string;
};

export type LiveAccess =
  | {
      ok: true;
      user: { id: string; name: string; role: Role };
      isOwner: boolean; // the class's tutor or an admin: runs the call, may save the board
      passEndsAt: Date; // the video pass ends here
      cls: LiveClass;
    }
  | { ok: false; message: string };

// THE one access check for a live class. The video room and the whiteboard are both opened
// only after this says yes, on the server. It gathers the facts from the database (the
// person from their login session, never from the browser) and lets decideLiveAccess rule.
export async function liveClassAccess(classId: string, now = new Date()): Promise<LiveAccess> {
  const sessionUser = await getCurrentUser();
  const user = sessionUser
    ? { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role as Role, status: sessionUser.status as UserStatus }
    : null;

  const row = user
    ? await db.classSlot.findUnique({
        where: { id: classId },
        select: {
          id: true,
          title: true,
          startsAt: true,
          endsAt: true,
          course: { select: { id: true, title: true } },
          tutor: { select: { userId: true, displayName: true } },
        },
      })
    : null;

  // Only a student's own bookings are read, and only for a student.
  const bookings =
    user?.role === "STUDENT" && row
      ? await db.booking.findMany({
          where: { classId, studentId: user.id },
          select: { status: true, createdAt: true },
          take: 20,
        })
      : [];

  const decision = decideLiveAccess(
    {
      user,
      cls: row ? { startsAt: row.startsAt, endsAt: row.endsAt, tutorUserId: row.tutor.userId } : null,
      bookingStatus: pickBooking(bookings),
    },
    now,
  );
  if (!decision.ok || !user || !row) return decision.ok ? { ok: false, message: "This class doesn't exist." } : decision;

  return {
    ok: true,
    user: { id: user.id, name: user.name, role: user.role },
    isOwner: decision.isOwner,
    passEndsAt: decision.passEndsAt,
    cls: {
      id: row.id,
      title: row.title,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      courseId: row.course.id,
      courseTitle: row.course.title,
      tutorName: row.tutor.displayName,
    },
  };
}
