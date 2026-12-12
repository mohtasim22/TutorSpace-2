import "server-only";
import { db } from "@/lib/db";
import { courseAccess, NOT_IN_COURSE, type CourseAccess } from "@/server/courses/access";

export type MaterialAccess =
  | {
      ok: true;
      access: Extract<CourseAccess, { ok: true }>;
      material: { id: string; courseId: string; title: string; fileUrl: string };
      // May ask Claude for something about this material: the course's tutor or a paid student.
      // (An admin may look, but not spend the AI budget.)
      canUseAi: boolean;
    }
  | { ok: false; message: string; signIn?: true };

export const NOT_CONFIGURED = "The AI study tools aren't set up on this server yet.";
export const NOT_FOR_ADMIN = "The AI study tools are for the course's tutor and its students.";

// Step 1 of every AI request, and of the material's page: may this person open this PDF's
// study tools? The course rule decides (M5's courseAccess: the course's tutor, an admin, or a
// student with a paid booking in it). A material that doesn't exist, or isn't a PDF, gets the
// same refusal as someone else's course, so an outsider learns nothing about it.
export async function materialAccess(materialId: string): Promise<MaterialAccess> {
  const material = await db.material.findUnique({
    where: { id: materialId },
    select: { id: true, courseId: true, kind: true, title: true, fileUrl: true },
  });
  const access = await courseAccess(material?.courseId ?? "");
  if (!access.ok) return access;
  if (!material || material.kind !== "PDF") return { ok: false, message: NOT_IN_COURSE };
  return {
    ok: true,
    access,
    material: { id: material.id, courseId: material.courseId, title: material.title, fileUrl: material.fileUrl },
    canUseAi: access.manage || access.user.role === "STUDENT",
  };
}
