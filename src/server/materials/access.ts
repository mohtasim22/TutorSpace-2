import "server-only";
import type { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/server/auth/session";

export type MaterialAccess =
  | { ok: true; user: { id: string; role: Role }; course: { id: string; title: string; tutorName: string } }
  | { ok: false; message: string; signIn?: true };

// Who may open a course's notes and files: the course's tutor, an admin, or a student with a
// paid booking (CONFIRMED, or COMPLETED after the class) in any class of that course.
// The same rule will guard the AI study tools in M6.
export async function courseMaterialAccess(courseId: string): Promise<MaterialAccess> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please sign in to see this course's notes.", signIn: true };
  if (user.status !== "ACTIVE") return { ok: false, message: "Your account is suspended." };
  const role = user.role as Role;

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, title: true, tutor: { select: { userId: true, displayName: true } } },
  });
  const refused: MaterialAccess = {
    ok: false,
    message: "A course's notes are for its tutor and the students who have paid for a class in it.",
  };
  if (!course) return refused;

  let allowed = role === "ADMIN" || (role === "TUTOR" && course.tutor.userId === user.id);
  if (!allowed && role === "STUDENT") {
    const paid = await db.booking.count({
      where: { studentId: user.id, status: { in: ["CONFIRMED", "COMPLETED"] }, class: { courseId } },
    });
    allowed = paid > 0;
  }
  if (!allowed) return refused;
  return {
    ok: true,
    user: { id: user.id, role },
    course: { id: course.id, title: course.title, tutorName: course.tutor.displayName },
  };
}
