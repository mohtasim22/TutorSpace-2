"use client";

import { startTransition, useActionState, useState } from "react";
import { reportProblemAction, type ActionState } from "@/app/(shared)/quizzes/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

// "Report a problem": a student tells the tutor that a question looks wrong. The tutor gets a
// notification and sees the question, as the student saw it, on the PDF's page.
export function ReportProblem({ quizId, questionNumber }: { quizId: string; questionNumber: number }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(reportProblemAction, null);

  if (state?.ok) {
    return (
      <p role="status" className="text-sm font-semibold text-success">
        Thanks. Your tutor will check question {questionNumber}.
      </p>
    );
  }
  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Report a problem
      </Button>
    );
  }
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }
  const id = `report-${quizId}-${questionNumber}`;
  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-2 rounded-lg bg-raised p-3">
      <input type="hidden" name="quizId" value={quizId} />
      <input type="hidden" name="questionNumber" value={questionNumber} />
      <Field>
        <FieldLabel htmlFor={id}>What looks wrong in question {questionNumber}? (optional)</FieldLabel>
        <Textarea id={id} name="note" rows={2} maxLength={500} />
      </Field>
      {state?.ok === false && <FieldError>{state.message}</FieldError>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" size="sm" disabled={pending}>
          {pending ? "Sending…" : "Send to my tutor"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
