import "server-only";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";

// The signed-in tutor's profile id, but only if an admin has approved the profile.
// Every change to courses and classes starts here.
export async function approvedTutorId() {
  const user = await requireRole("TUTOR");
  const profile = await db.tutorProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  return profile?.status === "APPROVED" ? profile.id : null;
}