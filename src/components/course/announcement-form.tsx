"use client";

import { startTransition, useActionState, useRef } from "react";
import { postAnnouncementAction, type ActionState } from "@/app/(shared)/courses/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

// The tutor posts a short message to everyone in the course (they are notified).
export function AnnouncementForm({ courseId }: { courseId: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (prev, data) => {
    const result = await postAnnouncementAction(prev, data);
    if (result?.ok) form.current?.reset();
    return result;
  }, null);

  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <form ref={form} onSubmit={onSubmit} className="flex flex-col gap-3 rounded-xl bg-card p-5" noValidate>
      <input type="hidden" name="courseId" value={courseId} />
      <Field data-invalid={state?.ok === false}>
        <FieldLabel htmlFor="announcement">New announcement</FieldLabel>
        <Textarea id="announcement" name="body" rows={3} maxLength={2000} aria-invalid={state?.ok === false} />
        {state?.ok === false && <FieldError>{state.message}</FieldError>}
      </Field>
      {state?.ok && (
        <p role="status" className="font-semibold text-success">
          Posted. Students in the course are notified.
        </p>
      )}
      <Button type="submit" variant="secondary" className="self-start" disabled={pending}>
        {pending ? "Posting…" : "Post"}
      </Button>
    </form>
  );
}
