import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReviewForm } from "@/components/booking/review-form";
import { formatClassTime } from "@/lib/time";
import { getReviewPage } from "@/server/reviews/reviews";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Rate this class · TutorSpace" };

// A student rates a class they paid for, once it has ended. Their first name, the stars and
// the comment appear on the tutor's page.
export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const booking = await getReviewPage(id, await pageNow());
  if (!booking) notFound(); // not the student's own booking
  const cls = booking.class;

  return (
    <>
      <Link href="/student/bookings" className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← My classes
      </Link>
      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground">
          {cls.course.title} · {cls.tutor.displayName}
        </p>
        <h1 className="text-4xl font-extrabold tracking-tight">
          {booking.review ? "Your review" : "Rate this class"}: {cls.title}
        </h1>
        <p className="text-muted-foreground tabular-nums">{formatClassTime(cls.startsAt, cls.endsAt)}</p>
      </div>
      {booking.refusal ? (
        <p role="alert" className="text-lg text-muted-foreground">
          {booking.refusal}
        </p>
      ) : (
        <>
          <p className="max-w-2xl text-muted-foreground">
            Your first name, the stars and your comment appear on the tutor&apos;s page. You can change them later.
          </p>
          <ReviewForm bookingId={booking.id} rating={booking.review?.rating ?? null} comment={booking.review?.comment ?? null} />
        </>
      )}
    </>
  );
}
