"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { saveClassAction, type ClassFormState } from "@/app/(tutor)/tutor/classes/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Values = {
  title: string;
  description: string;
  startsAt: string; // "2026-12-13T18:00", Dhaka time
  durationMinutes: string;
  capacity: string;
  priceBdt: string;
};

// A new class on a course, or an edit of a class (classId given).
export function ClassForm({
  courseId,
  classId,
  initial,
  minStart,
}: {
  courseId: string;
  classId?: string;
  initial: Values;
  minStart: string;
}) {
  const [state, formAction, pending] = useActionState<ClassFormState, FormData>(saveClassAction, null);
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
      {classId && <input type="hidden" name="classId" value={classId} />}

      <Field data-invalid={!!fieldError("title")}>
        <FieldLabel htmlFor="title">Class title</FieldLabel>
        <Input id="title" name="title" defaultValue={initial.title} aria-invalid={!!fieldError("title")} />
        <FieldError>{fieldError("title")}</FieldError>
      </Field>

      <Field data-invalid={!!fieldError("description")}>
        <FieldLabel htmlFor="description">What this class covers (optional)</FieldLabel>
        <Textarea
          id="description"
          name="description"
          rows={3}
          defaultValue={initial.description}
          aria-invalid={!!fieldError("description")}
        />
        <FieldError>{fieldError("description")}</FieldError>
      </Field>

      <Field data-invalid={!!fieldError("startsAt")}>
        <FieldLabel htmlFor="startsAt">Starts</FieldLabel>
        <Input
          id="startsAt"
          name="startsAt"
          type="datetime-local"
          min={minStart}
          defaultValue={initial.startsAt}
          aria-invalid={!!fieldError("startsAt")}
        />
        <FieldDescription>Bangladesh time.</FieldDescription>
        <FieldError>{fieldError("startsAt")}</FieldError>
      </Field>

      <div className="grid gap-5 sm:grid-cols-3">
        <Field data-invalid={!!fieldError("durationMinutes")}>
          <FieldLabel htmlFor="durationMinutes">Length (minutes)</FieldLabel>
          <Input
            id="durationMinutes"
            name="durationMinutes"
            type="number"
            min={15}
            max={240}
            step={15}
            defaultValue={initial.durationMinutes}
            className="tabular-nums"
            aria-invalid={!!fieldError("durationMinutes")}
          />
          <FieldDescription>15 to 240.</FieldDescription>
          <FieldError>{fieldError("durationMinutes")}</FieldError>
        </Field>

        <Field data-invalid={!!fieldError("capacity")}>
          <FieldLabel htmlFor="capacity">Room limit (seats)</FieldLabel>
          <Input
            id="capacity"
            name="capacity"
            type="number"
            min={1}
            max={50}
            defaultValue={initial.capacity}
            className="tabular-nums"
            aria-invalid={!!fieldError("capacity")}
          />
          <FieldDescription>1 = a one-to-one class.</FieldDescription>
          <FieldError>{fieldError("capacity")}</FieldError>
        </Field>

        <Field data-invalid={!!fieldError("priceBdt")}>
          <FieldLabel htmlFor="priceBdt">Price per seat (৳)</FieldLabel>
          <Input
            id="priceBdt"
            name="priceBdt"
            type="number"
            min={10}
            max={50000}
            defaultValue={initial.priceBdt}
            className="tabular-nums"
            aria-invalid={!!fieldError("priceBdt")}
          />
          <FieldDescription>Whole taka, at least ৳10.</FieldDescription>
          <FieldError>{fieldError("priceBdt")}</FieldError>
        </Field>
      </div>

      {state?.ok === false && <FieldError>{state.message}</FieldError>}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Saving…" : classId ? "Save class" : "Create class"}
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href={`/tutor/courses/${courseId}`}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}