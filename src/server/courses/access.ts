import "server-only";
import type { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/server/auth/session";

export type CourseAccess =
  | {
      ok: true;
      user: { id: string; name: string; role: Role };
      course: { id: string; title: string; archived: boolean; tutorId: string; tutorUserId: string; tutorName: string };
      // The course's own (approved) tutor: may post, upload, set and grade homework.
      manage: boolean;
    }
  | { ok: false; message: string; signIn?: true };

export const NOT_IN_COURSE = "A course space is for its tutor and the students who have paid for a class in it.";

// Who may open a course's space (its notes, homework and announcements): the course's tutor,
// an admin, or a student with a paid booking (CONFIRMED, or COMPLETED after the class) in any
// class of that course. Checked on the server for every page and every action. The AI study
// tools (M6) use the same rule.
export async function courseAccess(courseId: string): Promise<CourseAccess> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please sign in to open this course.", signIn: true };
  if (user.status !== "ACTIVE") return { ok: false, message: "Your account is suspended." };
  const role = user.role as Role;

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      title: true,
      status: true,
      tutor: { select: { id: true, userId: true, displayName: true, status: true } },
    },
  });
  const refused: CourseAccess = { ok: false, message: NOT_IN_COURSE };
  if (!course) return refused;

  const owner = role === "TUTOR" && course.tutor.userId === user.id;
  let allowed = role === "ADMIN" || owner;
  if (!allowed && role === "STUDENT") {
    const paid = await db.booking.count({
      where: { studentId: user.id, status: { in: ["CONFIRMED", "COMPLETED"] }, class: { courseId } },
    });
    allowed = paid > 0;
  }
  if (!allowed) return refused;
  return {
    ok: true,
    user: { id: user.id, name: user.name, role },
    course: {
      id: course.id,
      title: course.title,
      archived: course.status === "ARCHIVED",
      tutorId: course.tutor.id,
      tutorUserId: course.tutor.userId,
      tutorName: course.tutor.displayName,
    },
    manage: owner && course.tutor.status === "APPROVED",
  };
}

export type ManageAccess = Extract<CourseAccess, { ok: true }> | { ok: false; message: string };

// For adding to a course (notes, homework, announcements): only its own approved tutor, and
// only while the course is active.
export async function courseManager(courseId: string): Promise<ManageAccess> {
  const access = await courseAccess(courseId);
  if (!access.ok) return { ok: false, message: access.message };
  if (!access.manage) return { ok: false, message: "Only the course's tutor can do this." };
  if (access.course.archived) return { ok: false, message: "This course is archived. Restore it to add to it." };
  return access;
}

// The students who have paid for a class in the course: they get its news.
// `tx` is the transaction the news itself is written in.
export async function paidStudentIds(
  tx: Pick<typeof db, "booking">,
  courseId: string,
): Promise<string[]> {
  const rows = await tx.booking.findMany({
    where: { status: { in: ["CONFIRMED", "COMPLETED"] }, class: { courseId }, student: { status: "ACTIVE" } },
    distinct: ["studentId"],
    select: { studentId: true },
  });
  return rows.map((row) => row.studentId);
}
