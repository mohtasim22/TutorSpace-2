import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";
import { statusAfterSave, tutorProfileSchema } from "@/server/tutors/rules";

// Fields a tutor sees on their own profile page.
const ownProfileSelect = {
  id: true,
  displayName: true,
  headline: true,
  bio: true,
  qualification: true,
  subjects: true,
  status: true,
  reviewNote: true,
} as const;

export async function getMyTutorProfile() {
  const user = await requireRole("TUTOR");
  return db.tutorProfile.findUnique({ where: { userId: user.id }, select: ownProfileSelect });
}

export type SaveResult =
  | { ok: true }
  | { ok: false; message: string; fieldErrors: Record<string, string[] | undefined> };

// Creates or updates the signed-in tutor's profile. The user comes from the session,
// never from the form, so nobody can write someone else's profile.
export async function saveMyTutorProfile(input: unknown): Promise<SaveResult> {
  const user = await requireRole("TUTOR");
  const parsed = tutorProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please fix the marked fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const existing = await db.tutorProfile.findUnique({
    where: { userId: user.id },
    select: { status: true },
  });
  const status = statusAfterSave(existing?.status ?? null);
  // Sending a profile back for review clears the old decision.
  const review = status === "PENDING" ? { reviewNote: null, reviewedAt: null } : {};

  await db.tutorProfile.upsert({
    where: { userId: user.id },
    create: { ...parsed.data, userId: user.id, status },
    update: { ...parsed.data, status, ...review },
    select: { id: true },
  });
  return { ok: true };
}