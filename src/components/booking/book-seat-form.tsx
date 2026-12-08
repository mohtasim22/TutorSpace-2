"use client";

import { startTransition, useActionState } from "react";
import { bookSeatAction, type BookFormState } from "@/app/(public)/classes/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatBdt } from "@/lib/money";
import { PHONE_EXAMPLE } from "@/lib/phone";

// The Book a seat button, with the phone number field the first time a student books.
export function BookSeatForm({ classId, needsPhone, priceBdt }: { classId: string; needsPhone: boolean; priceBdt: number }) {
  const [state, formAction, pending] = useActionState<BookFormState, FormData>(bookSeatAction, null);
  const phoneError = state && !state.ok ? state.fieldErrors.phone?.[0] : undefined;
  const message = state && !state.ok && !phoneError ? state.message : undefined;

  // Submit by hand (not <form action>) so the phone field keeps what was typed when the server sends errors back.
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="classId" value={classId} />
      {needsPhone && (
        <Field data-invalid={!!phoneError}>
          <FieldLabel htmlFor="phone">Mobile number</FieldLabel>
          <Input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder={PHONE_EXAMPLE}
            className="tabular-nums"
            aria-invalid={!!phoneError}
          />
          <FieldDescription>
            The payment page needs it. We ask once, and never show it to tutors or other students.
          </FieldDescription>
          <FieldError>{phoneError}</FieldError>
        </Field>
      )}
      <p className="text-muted-foreground">
        Your seat is held for 15 minutes while you pay <span className="tabular-nums">{formatBdt(priceBdt)}</span> on the
        SSLCommerz payment page (card, bKash, Nagad, Rocket or bank).
      </p>
      {message && <FieldError>{message}</FieldError>}
      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending ? "Booking…" : "Book a seat"}
      </Button>
    </form>
  );
}
