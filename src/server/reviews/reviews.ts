import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";
import { notifyUsers, short } from "@/server/notifications/notify";

export type ReviewResult = { ok: true } | { ok: false; message: string };

export const reviewSchema = z.object({
  rating: z.coerce
    .number("Pick from 1 to 5 stars.")
    .int("Pick from 1 to 5 stars.")
    .min(1, "Pick from 1 to 5 stars.")
    .max(5, "Pick from 1 to 5 stars."),
  comment: z
    .string()
    .trim()
    .max(1000, "A comment can have at most 1000 characters.")
    .optional()
    .transform((text) => text || null),
});

// Who may rate a class: the student who paid for it (CONFIRMED, or COMPLETED), once it has
// ended. One review per booking; it can be changed later.
function whyNot(booking: { status: string; class: { endsAt: Date } }, now: Date): string | null {
  if (booking.status !== "CONFIRMED" && booking.status !== "COMPLETED") return "You can rate a class you paid for.";
  if (booking.class.endsAt > now) return "You can rate this class once it has ended.";
  return null;
}

// The review page: the student's own booking, and their review if there is one.
export async function getReviewPage(bookingId: string, now: Date) {
  const user = await requireRole("STUDENT");
  const booking = await db.booking.findFirst({
    where: { id: bookingId, studentId: user.id },
    select: {
      id: true,
      status: true,
      class: {
        select: {
          title: true,
          startsAt: true,
          endsAt: true,
          course: { select: { title: true } },
          tutor: { select: { displayName: true } },
        },
      },
      review: { select: { rating: true, comment: true } },
    },
  });
  if (!booking) return null;
  return { ...booking, refusal: whyNot(booking, now) };
}

// The tutor's star rating is kept on their profile (the average and the count of VISIBLE
// reviews), worked out again from the reviews themselves whenever one changes.
export async function refreshTutorRating(tx: Prisma.TransactionClient, tutorId: string) {
  const stats = await tx.review.aggregate({
    where: { tutorId, status: "VISIBLE" },
    _avg: { rating: true },
    _count: { _all: true },
  });
  await tx.tutorProfile.update({
    where: { id: tutorId },
    data: { ratingAvg: stats._avg.rating, reviewCount: stats._count._all },
    select: { id: true },
  });
}

export async function saveReview(bookingId: string, input: unknown, now = new Date()): Promise<ReviewResult> {
  const user = await requireRole("STUDENT");
  return saveReviewFor({ id: user.id, name: user.name }, bookingId, input, now);
}

// Saves (or changes) a student's review and the tutor's rating in one transaction.
// The tutor's profile row is LOCKED first (SELECT ... FOR UPDATE): two students rating the same
// tutor at the same moment then take turns, so each one's average counts the other's review.
// Without the lock, both could count only their own and the second would overwrite the first.
export async function saveReviewFor(
  user: { id: string; name: string },
  bookingId: string,
  input: unknown,
  now = new Date(),
): Promise<ReviewResult> {
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the review." };

  return db.$transaction(async (tx) => {
    const booking = await tx.booking.findFirst({
      where: { id: bookingId, studentId: user.id },
      select: { status: true, class: { select: { title: true, endsAt: true, tutorId: true, tutor: { select: { userId: true } } } } },
    });
    if (!booking) return { ok: false as const, message: "That booking wasn't found." };
    const refusal = whyNot(booking, now);
    if (refusal) return { ok: false as const, message: refusal };

    const { tutorId } = booking.class;
    await tx.$queryRaw`SELECT "id" FROM "tutorProfile" WHERE "id" = ${tutorId} FOR UPDATE`;
    const existing = await tx.review.findUnique({ where: { bookingId }, select: { id: true } });
    if (existing) {
      await tx.review.update({ where: { bookingId }, data: parsed.data, select: { id: true } });
    } else {
      await tx.review.create({
        data: { bookingId, tutorId, studentId: user.id, ...parsed.data },
        select: { id: true },
      });
      await notifyUsers(
        tx,
        [booking.class.tutor.userId],
        `${short(user.name, 40)} rated ${short(booking.class.title)} ${parsed.data.rating} out of 5`,
        `/tutors/${tutorId}#reviews`,
      );
    }
    await refreshTutorRating(tx, tutorId);
    return { ok: true as const };
  });
}

// A tutor's latest visible reviews, for their public page. Only the student's first name is
// shown, never the full name or the email.
export async function listTutorReviews(tutorId: string) {
  const rows = await db.review.findMany({
    where: { tutorId, status: "VISIBLE" },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, rating: true, comment: true, createdAt: true, student: { select: { name: true } } },
  });
  return rows.map(({ student, ...review }) => ({ ...review, firstName: student.name.trim().split(/\s+/)[0] || "A student" }));
}
