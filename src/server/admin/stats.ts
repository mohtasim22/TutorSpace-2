import "server-only";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";

// How many accounts of each role exist. Admin only: the function checks for
// itself, so no page can show these numbers to anyone else by mistake.
export async function countUsersByRole() {
  await requireRole("ADMIN");
  const groups = await db.user.groupBy({ by: ["role"], _count: { _all: true } });
  const count = (role: string) => groups.find((g) => g.role === role)?._count._all ?? 0;
  return { students: count("STUDENT"), tutors: count("TUTOR"), admins: count("ADMIN") };
}