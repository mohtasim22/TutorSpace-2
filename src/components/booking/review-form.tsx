"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { saveReviewAction, type ReviewFormState } from "@/app/(student)/student/bookings/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

// A student rates a finished class: 1 to 5 stars and an optional comment.
export function ReviewForm({
  bookingId,
  rating,
  comment,
}: {
  bookingId: string;
  rating: number | null;
  comment: string | null;
}) {
  const [state, formAction, pending] = useActionState<ReviewFormState, FormData>(saveReviewAction, null);
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-2xl flex-col gap-5" noValidate>
      <input type="hidden" name="bookingId" value={bookingId} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-medium">Your rating</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((stars) => (
            <label
              key={stars}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-card px-4 font-semibold has-checked:bg-primary-soft has-checked:text-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/60"
            >
              <input type="radio" name="rating" value={stars} defaultChecked={rating === stars} className="sr-only" />
              <span aria-hidden>{"★".repeat(stars)}</span>
              <span className="sr-only">
                {stars} {stars === 1 ? "star" : "stars"}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field>
        <FieldLabel htmlFor="comment">What was good, or could be better? (optional)</FieldLabel>
        <Textarea id="comment" name="comment" rows={4} maxLength={1000} defaultValue={comment ?? ""} />
      </Field>
      {state?.ok === false && <FieldError>{state.message}</FieldError>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Saving…" : "Save review"}
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href="/student/bookings">Cancel</Link>
        </Button>
      </div>
    </form>
  );
}
