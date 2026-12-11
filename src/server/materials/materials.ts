import "server-only";
import { db } from "@/lib/db";
import { courseMaterialAccess } from "@/server/materials/access";

// A course's notes, newest first, for the people allowed to see them (see courseMaterialAccess).
export async function listCourseMaterials(courseId: string) {
  const access = await courseMaterialAccess(courseId);
  if (!access.ok) return access;
  const items = await db.material.findMany({
    where: { courseId },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      kind: true,
      title: true,
      fileUrl: true,
      createdAt: true,
      class: { select: { title: true, startsAt: true } },
    },
  });
  return { ...access, items };
}
