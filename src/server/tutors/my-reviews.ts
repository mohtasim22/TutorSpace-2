import "server-only";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";

// The signed-in tutor's reviews: the rating, how the stars are spread, and the latest
// comments. Like the public tutor page, only visible reviews and the student's first name.
export async function myReviews() {
  const user = await requireRole("TUTOR");
  const profile = await db.tutorProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, ratingAvg: true, reviewCount: true },
  });
  if (!profile) return null;
  const [reviews, spread] = await Promise.all([
    db.review.findMany({
      where: { tutorId: profile.id, status: "VISIBLE" },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        rating: true,
        comment: true,
        createdAt: true,
        student: { select: { name: true } },
        booking: { select: { class: { select: { title: true } } } },
      },
    }),
    db.review.groupBy({ by: ["rating"], where: { tutorId: profile.id, status: "VISIBLE" }, _count: { _all: true } }),
  ]);
  const stars = [5, 4, 3, 2, 1].map((rating) => ({
    rating,
    count: spread.find((s) => s.rating === rating)?._count._all ?? 0,
  }));
  return {
    ratingAvg: profile.ratingAvg,
    reviewCount: profile.reviewCount,
    stars,
    reviews: reviews.map(({ student, booking, ...r }) => ({
      ...r,
      firstName: student.name.trim().split(/\s+/)[0] ?? "",
      classTitle: booking.class.title,
    })),
  };
}
