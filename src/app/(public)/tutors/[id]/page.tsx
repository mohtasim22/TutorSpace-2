import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClassCard } from "@/components/tutor/class-card";
import { TutorProfileView } from "@/components/tutor/profile-view";
import { Rating } from "@/components/tutor/rating";
import { formatDay } from "@/lib/time";
import { listTutorReviews } from "@/server/reviews/reviews";
import { getPublicTutor } from "@/server/tutors/public";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Tutor · TutorSpace" };

export default async function PublicTutorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tutor = await getPublicTutor(id, await pageNow());
  // Not approved, or no such tutor: the same "not found" either way.
  if (!tutor) notFound();
  const reviews = await listTutorReviews(tutor.id);

  return (
    <>
      <Link href="/tutors" className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← Find a tutor
      </Link>
      <TutorProfileView profile={tutor} headingLevel="h1" />
      <Rating avg={tutor.ratingAvg} count={tutor.reviewCount} />

      <section aria-labelledby="courses" className="flex max-w-2xl flex-col gap-6">
        <h2 id="courses" className="font-heading text-2xl font-bold">
          Courses and upcoming classes
        </h2>
        {tutor.courses.length === 0 && (
          <p className="rounded-xl bg-card p-5 text-muted-foreground">No courses yet.</p>
        )}
        {tutor.courses.map((course) => (
          <section key={course.id} aria-labelledby={`course-${course.id}`} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h3 id={`course-${course.id}`} className="text-xl font-bold">
                {course.title}
              </h3>
              <p className="text-sm text-faint">{course.subject}</p>
            </div>
            <p className="whitespace-pre-line text-muted-foreground">{course.description}</p>
            {course.classes.length === 0 ? (
              <p className="text-faint">No upcoming classes in this course.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {course.classes.map((item) => (
                  <li key={item.id}>
                    <ClassCard item={item} href={`/classes/${item.id}`} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </section>

      <section id="reviews" aria-labelledby="reviews-h" className="flex max-w-2xl scroll-mt-6 flex-col gap-3">
        <h2 id="reviews-h" className="font-heading text-2xl font-bold">
          What students say
        </h2>
        {reviews.length === 0 ? (
          <p className="rounded-xl bg-card p-5 text-muted-foreground">No reviews yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {reviews.map((review) => (
              <li key={review.id} className="flex flex-col gap-1 rounded-xl bg-card p-5">
                <span className="font-semibold">
                  <span aria-hidden className="text-primary">
                    {"★".repeat(review.rating)}
                  </span>
                  <span className="sr-only">{review.rating} out of 5</span> {review.firstName}
                </span>
                {review.comment && <p className="whitespace-pre-line text-muted-foreground">{review.comment}</p>}
                <span className="text-sm text-faint">{formatDay(review.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}