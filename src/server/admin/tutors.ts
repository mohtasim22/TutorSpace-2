import "server-only";
import { after } from "next/server";
import { z } from "zod";
import type { TutorStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { sendEmail, tutorApprovedEmail, tutorRejectedEmail } from "@/lib/email";
import { requireRole } from "@/server/auth/session";
import { reviewableStatuses, tutorReviewSchema } from "@/server/tutors/rules";

// Tutor profiles with one status, the longest-waiting first. Admin only.
export async function listTutorProfiles(status: TutorStatus) {
  await requireRole("ADMIN");
  return db.tutorProfile.findMany({
    where: { status },
    orderBy: { updatedAt: "asc" },
    select: { id: true, displayName: true, headline: true, subjects: true, updatedAt: true },
  });
}

export async function countTutorProfiles() {
  await requireRole("ADMIN");
  const groups = await db.tutorProfile.groupBy({ by: ["status"], _count: { _all: true } });
  const count = (status: TutorStatus) => groups.find((g) => g.status === status)?._count._all ?? 0;
  return { PENDING: count("PENDING"), APPROVED: count("APPROVED"), REJECTED: count("REJECTED") };
}

// One profile, everything the admin needs to decide. No email address: the decision doesn't need it.
export async function getTutorProfileForReview(id: string) {
  await requireRole("ADMIN");
  return db.tutorProfile.findUnique({
    where: { id },
    select: {
      id: true,
      displayName: true,
      headline: true,
      bio: true,
      qualification: true,
      subjects: true,
      status: true,
      reviewNote: true,
      updatedAt: true,
    },
  });
}

export type ReviewResult =
  | { ok: true; status: TutorStatus }
  | { ok: false; message: string; fieldErrors: Record<string, string[] | undefined> };

// Approve or reject a tutor, then email them.
export async function reviewTutor(input: unknown): Promise<ReviewResult> {
  await requireRole("ADMIN");
  const parsed = tutorReviewSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please fix the marked fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }
  const review = parsed.data;
  const status: TutorStatus = review.decision === "APPROVE" ? "APPROVED" : "REJECTED";

  // One conditional update instead of "read, check, then write". It changes the profile only
  // if its status still allows this decision AND the tutor hasn't saved since the admin opened
  // it, so two admins clicking at once, or a tutor editing mid-review, can't slip in between.
  const { count } = await db.tutorProfile.updateMany({
    where: {
      id: review.profileId,
      status: { in: reviewableStatuses(review.decision) },
      updatedAt: new Date(review.seenAt),
    },
    data: {
      status,
      reviewNote: review.decision === "REJECT" ? review.note : null,
      reviewedAt: new Date(),
    },
  });
  if (count === 0) {
    return {
      ok: false,
      message: "This profile changed or was reviewed since you opened it. Reload the page and check it again.",
      fieldErrors: {},
    };
  }

  const tutor = await db.tutorProfile.findUnique({
    where: { id: review.profileId },
    select: { user: { select: { name: true, email: true } } },
  });
  if (tutor) {
    const { name, email } = tutor.user;
    // Sent after the reply, so the admin doesn't wait for the mail server.
    // The decision is already saved: a failed email is logged, not undone.
    after(async () => {
      try {
        const site = process.env.BETTER_AUTH_URL;
        const message =
          review.decision === "APPROVE"
            ? tutorApprovedEmail(name, `${site}/tutor`)
            : tutorRejectedEmail(name, review.note, `${site}/tutor/profile`);
        await sendEmail({ to: email, ...message });
      } catch (error) {
        console.error("Tutor review email was not sent:", error);
      }
    });
  }
  return { ok: true, status };
}