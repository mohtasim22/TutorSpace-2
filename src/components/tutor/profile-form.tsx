"use client";
import Link from "next/link";
import { startTransition, useActionState } from "react";
import {
  saveProfileAction,
  type ProfileFormState,
} from "@/app/(tutor)/tutor/profile/actions";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SUBJECTS } from "@/lib/subjects";

type Values = {
  displayName: string;
  headline: string;
  bio: string;
  qualification: string;
  subjects: string[];
};

export function TutorProfileForm({
  initial,
  isNew,
}: {
  initial: Values;
  isNew: boolean;
}) {
  const [state, formAction, pending] = useActionState<
    ProfileFormState,
    FormData
  >(saveProfileAction, null);
  const errors = state && !state.ok ? state.fieldErrors : {};
  const fieldError = (name: keyof Values) => errors[name]?.[0];

  // Submit by hand (not <form action>) so the fields keep what was typed when the server sends errors back.
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex max-w-2xl flex-col gap-5"
      noValidate
    >
      <Field data-invalid={!!fieldError("displayName")}>
        <FieldLabel htmlFor="displayName">Name students see</FieldLabel>
        <Input
          id="displayName"
          name="displayName"
          defaultValue={initial.displayName}
          aria-invalid={!!fieldError("displayName")}
        />
        <FieldError>{fieldError("displayName")}</FieldError>
      </Field>

      <Field data-invalid={!!fieldError("headline")}>
        <FieldLabel htmlFor="headline">Headline</FieldLabel>
        <Input
          id="headline"
          name="headline"
          defaultValue={initial.headline}
          aria-invalid={!!fieldError("headline")}
        />
        <FieldDescription>
          One line, for example &quot;HSC Physics, 6 years of teaching&quot;.
        </FieldDescription>
        <FieldError>{fieldError("headline")}</FieldError>
      </Field>

      <Field data-invalid={!!fieldError("bio")}>
        <FieldLabel htmlFor="bio">About you</FieldLabel>
        <Textarea
          id="bio"
          name="bio"
          rows={6}
          defaultValue={initial.bio}
          aria-invalid={!!fieldError("bio")}
        />
        <FieldDescription>
          How you teach and who your classes are for. At least 50 characters.
        </FieldDescription>
        <FieldError>{fieldError("bio")}</FieldError>
      </Field>

      <Field data-invalid={!!fieldError("qualification")}>
        <FieldLabel htmlFor="qualification">Qualification</FieldLabel>
        <Input
          id="qualification"
          name="qualification"
          defaultValue={initial.qualification}
          aria-invalid={!!fieldError("qualification")}
        />
        <FieldError>{fieldError("qualification")}</FieldError>
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium">
          Subjects you teach (up to 5)
        </legend>
        <div className="flex flex-wrap gap-2">
          {SUBJECTS.map((subject) => (
            <label
              key={subject}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-md bg-card px-3.5 font-medium text-muted-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/60"
            >
              <input
                type="checkbox"
                name="subjects"
                value={subject}
                defaultChecked={initial.subjects.includes(subject)}
                className="sr-only"
              />
              {subject}
            </label>
          ))}
        </div>
        <FieldError>{fieldError("subjects")}</FieldError>
      </fieldset>

      {state?.ok === false && <FieldError>{state.message}</FieldError>}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Saving…" : isNew ? "Send for approval" : "Save profile"}
        </Button>
        {!isNew && (
          <Button asChild size="lg" variant="ghost">
            <Link href="/tutor/profile">Cancel</Link>
          </Button>
        )}
      </div>
    </form>
  );
}
