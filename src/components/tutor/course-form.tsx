"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { saveCourseAction, type CourseFormState } from "@/app/(tutor)/tutor/courses/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SUBJECTS } from "@/lib/subjects";

type Values = { title: string; subject: string; description: string };

// New course when there is no courseId; otherwise an edit of that course.
export function CourseForm({ courseId, initial }: { courseId?: string; initial: Values }) {
  const [state, formAction, pending] = useActionState<CourseFormState, FormData>(saveCourseAction, null);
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
      {courseId && <input type="hidden" name="courseId" value={courseId} />}

      <Field data-invalid={!!fieldError("title")}>
        <FieldLabel htmlFor="title">Course title</FieldLabel>
        <Input id="title" name="title" defaultValue={initial.title} aria-invalid={!!fieldError("title")} />
        <FieldDescription>For example &quot;HSC Physics: Mechanics&quot;.</FieldDescription>
        <FieldError>{fieldError("title")}</FieldError>
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium">Subject</legend>
        <div className="flex flex-wrap gap-2">
          {SUBJECTS.map((subject) => (
            <label
              key={subject}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-md bg-card px-3.5 font-medium text-muted-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/60"
            >
              <input
                type="radio"
                name="subject"
                value={subject}
                defaultChecked={initial.subject === subject}
                className="sr-only"
              />
              {subject}
            </label>
          ))}
        </div>
        <FieldError>{fieldError("subject")}</FieldError>
      </fieldset>

      <Field data-invalid={!!fieldError("description")}>
        <FieldLabel htmlFor="description">What the course covers</FieldLabel>
        <Textarea
          id="description"
          name="description"
          rows={6}
          defaultValue={initial.description}
          aria-invalid={!!fieldError("description")}
        />
        <FieldDescription>Topics, level and who it is for. At least 30 characters.</FieldDescription>
        <FieldError>{fieldError("description")}</FieldError>
      </Field>

      {state?.ok === false && <FieldError>{state.message}</FieldError>}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Saving…" : courseId ? "Save course" : "Create course"}
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href={courseId ? `/tutor/courses/${courseId}` : "/tutor/courses"}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}