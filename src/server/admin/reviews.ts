import "server-only";
import type { ReviewStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";
import { refreshTutorRating } from "@/server/reviews/reviews";

export const REVIEWS_LIMIT = 50;

// The latest reviews for the admin, hidden ones too (or one status only).
export async function listReviewsForAdmin(status: ReviewStatus | null) {
  await requireRole("ADMIN");
  return db.review.findMany({
    where: status ? { status } : {},
    orderBy: { createdAt: "desc" },
    take: REVIEWS_LIMIT,
    select: {
      id: true,
      rating: true,
      comment: true,
      status: true,
      createdAt: true,
      tutor: { select: { id: true, displayName: true } },
      student: { select: { name: true } },
      booking: { select: { class: { select: { title: true } } } },
    },
  });
}

export type ReviewStatusResult = { ok: true } | { ok: false; message: string };

// Hide a review (it leaves the tutor's page and their rating) or show it again. The tutor's
// average is worked out again in the same transaction, after LOCKING the tutor's row: the same
// lock as a student saving a review (M5), so a hide and a new review at the same moment can't
// overwrite each other's count.
export async function setReviewStatus(reviewId: string, status: unknown): Promise<ReviewStatusResult> {
  await requireRole("ADMIN");
  if (status !== "VISIBLE" && status !== "HIDDEN") return { ok: false, message: "Reload the page and try again." };
  const review = await db.review.findUnique({ where: { id: reviewId }, select: { tutorId: true } });
  if (!review) return { ok: false, message: "That review wasn't found." };
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "tutorProfile" WHERE "id" = ${review.tutorId} FOR UPDATE`;
    await tx.review.update({ where: { id: reviewId }, data: { status }, select: { id: true } });
    await refreshTutorRating(tx, review.tutorId);
  });
  return { ok: true };
}
