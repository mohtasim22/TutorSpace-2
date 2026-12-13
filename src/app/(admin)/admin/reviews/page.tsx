import type { Metadata } from "next";
import Link from "next/link";
import { setReviewStatusAction } from "@/app/(admin)/admin/actions";
import { FilterTabs } from "@/components/admin/filters";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { Badge } from "@/components/ui/badge";
import { formatDay } from "@/lib/time";
import { listReviewsForAdmin, REVIEWS_LIMIT } from "@/server/admin/reviews";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Reviews · TutorSpace" };

// The latest reviews. Hiding one takes it off the tutor's page and out of their rating (the
// rating is worked out again at once); showing it puts it back.
export default async function AdminReviewsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireRole("ADMIN");
  const { status: raw } = await searchParams;
  const status = raw === "VISIBLE" || raw === "HIDDEN" ? raw : null;
  const reviews = await listReviewsForAdmin(status);

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Reviews</h1>
      <FilterTabs
        label="Filter by status"
        tabs={[
          { href: "/admin/reviews", label: "All", current: status === null },
          { href: "/admin/reviews?status=VISIBLE", label: "Shown", current: status === "VISIBLE" },
          { href: "/admin/reviews?status=HIDDEN", label: "Hidden", current: status === "HIDDEN" },
        ]}
      />
      {reviews.length === 0 ? (
        <p className="rounded-xl bg-card p-5 text-muted-foreground">No reviews here.</p>
      ) : (
        <ul className="flex max-w-3xl flex-col gap-3">
          {reviews.map((review) => {
            const hidden = review.status === "HIDDEN";
            return (
              <li key={review.id} className="flex flex-col gap-2 rounded-xl bg-card p-5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-heading text-lg font-bold tabular-nums" aria-label={`${review.rating} of 5 stars`}>
                    {"★".repeat(review.rating)}
                    <span className="text-faint">{"★".repeat(5 - review.rating)}</span>
                  </span>
                  {hidden && <Badge variant="destructive">Hidden</Badge>}
                </span>
                {review.comment ? (
                  <p className="whitespace-pre-line break-words">{review.comment}</p>
                ) : (
                  <p className="text-muted-foreground">No comment.</p>
                )}
                <p className="text-sm text-faint">
                  {review.student.name} on {review.booking.class.title} with{" "}
                  <Link href={`/tutors/${review.tutor.id}`} className="text-primary underline-offset-4 hover:underline">
                    {review.tutor.displayName}
                  </Link>{" "}
                  · {formatDay(review.createdAt)}
                </p>
                <ConfirmAction
                  action={setReviewStatusAction}
                  fields={{ reviewId: review.id, status: hidden ? "VISIBLE" : "HIDDEN" }}
                  label={hidden ? "Show" : "Hide"}
                  question={
                    hidden
                      ? "Show this review again? It counts in the tutor's rating again."
                      : "Hide this review? It leaves the tutor's page and their rating."
                  }
                  confirmLabel={hidden ? "Yes, show" : "Yes, hide"}
                  danger={!hidden}
                />
              </li>
            );
          })}
        </ul>
      )}
      {reviews.length === REVIEWS_LIMIT && <p className="text-sm text-faint">Showing the newest {REVIEWS_LIMIT}.</p>}
    </>
  );
}
