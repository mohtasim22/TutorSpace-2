import type { Metadata } from "next";
import { Rating } from "@/components/tutor/rating";
import { formatDay } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { myReviews } from "@/server/tutors/my-reviews";

export const metadata: Metadata = { title: "Reviews · TutorSpace" };

// What students said after their classes: the rating, how the stars are spread, the comments.
export default async function MyReviewsPage() {
  await requireRole("TUTOR");
  const data = await myReviews();

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Reviews</h1>
        <p className="text-muted-foreground">
          Students can review a class after it ends. Reviews show on your public profile with the student&apos;s first
          name.
        </p>
      </div>

      {!data || data.reviewCount === 0 ? (
        <p className="rounded-xl bg-card p-5 text-muted-foreground">No reviews yet.</p>
      ) : (
        <div className="flex flex-wrap gap-6">
          <section aria-label="Rating" className="flex min-w-0 flex-[1_1_16rem] flex-col gap-4 self-start rounded-xl bg-card p-6">
            <span className="font-heading text-5xl font-extrabold tabular-nums">{data.ratingAvg?.toFixed(1)}</span>
            <Rating avg={data.ratingAvg} count={data.reviewCount} />
            <ul className="flex flex-col gap-2">
              {data.stars.map((s) => (
                <li key={s.rating} className="flex items-center gap-3 text-sm tabular-nums">
                  <span className="w-8">{s.rating} ★</span>
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-raised">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${data.reviewCount ? (s.count / data.reviewCount) * 100 : 0}%` }}
                    />
                  </span>
                  <span className="w-6 text-right text-muted-foreground">{s.count}</span>
                </li>
              ))}
            </ul>
          </section>
          <ul className="flex min-w-0 flex-[2_1_24rem] flex-col gap-3">
            {data.reviews.map((review) => (
              <li key={review.id} className="flex flex-col gap-1 rounded-xl bg-card p-5">
                <span className="font-semibold">
                  <span aria-hidden className="text-primary">
                    {"★".repeat(review.rating)}
                  </span>
                  <span className="sr-only">{review.rating} out of 5</span> {review.firstName}
                </span>
                <span className="text-sm text-muted-foreground break-words">{review.classTitle}</span>
                {review.comment && <p className="whitespace-pre-line break-words">{review.comment}</p>}
                <span className="text-sm text-faint">{formatDay(review.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
