import "server-only";
import { db } from "@/lib/db";
import { courseAccess } from "@/server/courses/access";
import { homeworkState } from "@/server/homework/rules";

// Everything on a course's space page (announcements, notes and files, homework), only after
// the course access check says yes. A student sees where their own homework stands; the tutor
// sees how many students have handed in and how many are graded.
export async function getCourseSpace(courseId: string, now: Date) {
  const access = await courseAccess(courseId);
  if (!access.ok) return access;
  const student = access.user.role === "STUDENT" ? access.user.id : null;

  const [announcements, materials, homework] = await Promise.all([
    db.announcement.findMany({
      where: { courseId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, body: true, createdAt: true },
    }),
    db.material.findMany({
      where: { courseId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        kind: true,
        title: true,
        fileUrl: true,
        sizeBytes: true,
        createdAt: true,
      },
    }),
    db.homework.findMany({
      where: { courseId },
      orderBy: { dueAt: "desc" },
      take: 100,
      select: {
        id: true,
        title: true,
        dueAt: true,
        maxPoints: true,
        // A student: only their own work. The tutor: everyone's, to count it.
        submissions: {
          where: student ? { studentId: student } : {},
          select: { points: true, gradedAt: true },
        },
      },
    }),
  ]);

  return {
    ...access,
    announcements,
    materials,
    homework: homework.map(({ submissions, ...item }) => {
      const mine = student ? (submissions[0] ?? null) : null;
      return {
        ...item,
        mine,
        state: student ? homeworkState(mine, item.dueAt, now) : null,
        handedIn: student ? null : submissions.length,
        graded: student ? null : submissions.filter((s) => s.gradedAt).length,
      };
    }),
  };
}
