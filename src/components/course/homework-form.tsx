"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { deleteHomeworkAction, saveHomeworkAction, type HomeworkFormState } from "@/app/(tutor)/tutor/homework/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Values = { title: string; instructions: string; dueAt: string; maxPoints: string };

// New homework on a course, or an edit of one (homeworkId given).
export function HomeworkForm({
  courseId,
  homeworkId,
  initial,
  minDue,
}: {
  courseId: string;
  homeworkId?: string;
  initial: Values;
  minDue: string;
}) {
  const [state, formAction, pending] = useActionState<HomeworkFormState, FormData>(saveHomeworkAction, null);
  const errors = state && !state.ok ? state.fieldErrors : {};
  const fieldError = (name: keyof Values) => errors[name]?.[0];

  // Submit by hand (not <form action>) so the fields keep what was typed when the server sends errors back.
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-2xl flex-col gap-5" noValidate>
      <input type="hidden" name="courseId" value={courseId} />
      {homeworkId && <input type="hidden" name="homeworkId" value={homeworkId} />}

      <Field data-invalid={!!fieldError("title")}>
        <FieldLabel htmlFor="title">Title</FieldLabel>
        <Input id="title" name="title" defaultValue={initial.title} aria-invalid={!!fieldError("title")} />
        <FieldError>{fieldError("title")}</FieldError>
      </Field>

      <Field data-invalid={!!fieldError("instructions")}>
        <FieldLabel htmlFor="instructions">What students should do</FieldLabel>
        <Textarea
          id="instructions"
          name="instructions"
          rows={6}
          defaultValue={initial.instructions}
          aria-invalid={!!fieldError("instructions")}
        />
        <FieldError>{fieldError("instructions")}</FieldError>
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={!!fieldError("dueAt")}>
          <FieldLabel htmlFor="dueAt">Due</FieldLabel>
          <Input
            id="dueAt"
            name="dueAt"
            type="datetime-local"
            min={minDue}
            defaultValue={initial.dueAt}
            aria-invalid={!!fieldError("dueAt")}
          />
          <FieldDescription>Bangladesh time. Work handed in later is marked Late.</FieldDescription>
          <FieldError>{fieldError("dueAt")}</FieldError>
        </Field>
        <Field data-invalid={!!fieldError("maxPoints")}>
          <FieldLabel htmlFor="maxPoints">Full mark (points)</FieldLabel>
          <Input
            id="maxPoints"
            name="maxPoints"
            type="number"
            min={1}
            max={100}
            defaultValue={initial.maxPoints}
            className="tabular-nums"
            aria-invalid={!!fieldError("maxPoints")}
          />
          <FieldDescription>1 to 100.</FieldDescription>
          <FieldError>{fieldError("maxPoints")}</FieldError>
        </Field>
      </div>

      {state?.ok === false && <FieldError>{state.message}</FieldError>}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Saving…" : homeworkId ? "Save homework" : "Set homework"}
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href={homeworkId ? `/courses/${courseId}/homework/${homeworkId}` : `/courses/${courseId}#homework`}>
            Cancel
          </Link>
        </Button>
      </div>
    </form>
  );
}

// Deleting is only possible while nobody has handed in work (the server checks).
export function DeleteHomeworkForm({ homeworkId }: { homeworkId: string }) {
  const [state, formAction, pending] = useActionState<HomeworkFormState, FormData>(deleteHomeworkAction, null);
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!window.confirm("Delete this homework? This can't be undone.")) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col items-start gap-2">
      <input type="hidden" name="homeworkId" value={homeworkId} />
      {state?.ok === false && <FieldError>{state.message}</FieldError>}
      <Button type="submit" size="lg" variant="destructive" disabled={pending}>
        {pending ? "Deleting…" : "Delete homework"}
      </Button>
    </form>
  );
}
