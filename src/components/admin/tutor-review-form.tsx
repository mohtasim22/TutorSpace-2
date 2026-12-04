"use client";

import { startTransition, useActionState } from "react";
import { reviewTutorAction, type ReviewFormState } from "@/app/(admin)/admin/tutors/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { TutorStatus } from "@/generated/prisma/enums";

const DONE: Record<TutorStatus, string> = {
  APPROVED: "Approved. The tutor has been emailed.",
  REJECTED: "Not approved. The tutor has been emailed the reason.",
  PENDING: "",
};

// The admin's decision. Which buttons show depends on the status, but the server checks again.
export function TutorReviewForm({ profileId, status, seenAt }: { profileId: string; status: TutorStatus; seenAt: string }) {
  const [state, formAction, pending] = useActionState<ReviewFormState, FormData>(reviewTutorAction, null);
  const noteError = state && !state.ok ? state.fieldErrors.note?.[0] : undefined;

  // Submit by hand so the reason stays typed when the server sends an error back.
  // The submitter is passed on so the server knows which button was pressed.
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget, event.nativeEvent.submitter);
    startTransition(() => formAction(form));
  }

  const done = state?.ok && <p className="font-semibold text-success">{DONE[state.status]}</p>;

  if (status === "REJECTED") {
    return (
      <>
        {done}
        <p className="max-w-2xl text-muted-foreground">
          Waiting for the tutor to fix their profile. It comes back to the waiting list when they save it.
        </p>
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-2xl flex-col gap-5" noValidate>
      {done}
      <input type="hidden" name="profileId" value={profileId} />
      <input type="hidden" name="seenAt" value={seenAt} />

      <Field data-invalid={!!noteError}>
        <FieldLabel htmlFor="note">{status === "PENDING" ? "Reason, if you reject" : "Reason for withdrawing approval"}</FieldLabel>
        <Textarea id="note" name="note" rows={3} aria-invalid={!!noteError} />
        <FieldDescription>The tutor sees this in an email and on their profile page. Say what to fix.</FieldDescription>
        <FieldError>{noteError}</FieldError>
      </Field>

      {state?.ok === false && <FieldError>{state.message}</FieldError>}

      <div className="flex flex-wrap gap-3">
        {status === "PENDING" && (
          <Button type="submit" name="decision" value="APPROVE" size="lg" disabled={pending}>
            Approve
          </Button>
        )}
        <Button type="submit" name="decision" value="REJECT" size="lg" variant="destructive" disabled={pending}>
          {status === "PENDING" ? "Reject" : "Withdraw approval"}
        </Button>
      </div>
    </form>
  );
}