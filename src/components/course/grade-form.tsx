"use client";

import { startTransition, useActionState } from "react";
import { gradeAction, type ActionState } from "@/app/(shared)/courses/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

// The tutor grades one student's work: points out of the full mark, and feedback.
// seenSubmittedAt is the version on screen: if the student replaced it meanwhile, the server
// refuses, so the tutor never grades work they haven't seen.
export function GradeForm({
  submissionId,
  seenSubmittedAt,
  maxPoints,
  points,
  feedback,
}: {
  submissionId: string;
  seenSubmittedAt: string;
  maxPoints: number;
  points: number | null;
  feedback: string | null;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(gradeAction, null);
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }
  const id = (name: string) => `${name}-${submissionId}`;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="submissionId" value={submissionId} />
      <input type="hidden" name="seenSubmittedAt" value={seenSubmittedAt} />
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <Field>
          <FieldLabel htmlFor={id("points")}>Points (out of {maxPoints})</FieldLabel>
          <Input
            id={id("points")}
            name="points"
            type="number"
            min={0}
            max={maxPoints}
            defaultValue={points ?? ""}
            className="tabular-nums"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={id("feedback")}>Feedback (optional)</FieldLabel>
          <Textarea id={id("feedback")} name="feedback" rows={2} maxLength={2000} defaultValue={feedback ?? ""} />
        </Field>
      </div>
      {state?.ok === false && <FieldError>{state.message}</FieldError>}
      {state?.ok && (
        <p role="status" className="font-semibold text-success">
          Grade saved. The student is notified.
        </p>
      )}
      <Button type="submit" variant="secondary" className="self-start" disabled={pending}>
        {pending ? "Saving…" : points === null ? "Save grade" : "Change grade"}
      </Button>
    </form>
  );
}
