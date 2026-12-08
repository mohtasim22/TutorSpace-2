"use client";

import { startTransition, useActionState } from "react";
import { payAction, type PayFormState } from "@/app/(public)/classes/actions";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { formatBdt } from "@/lib/money";

// Pay for a held seat: opens the SSLCommerz payment page.
export function PayForm({ bookingId, priceBdt }: { bookingId: string; priceBdt: number }) {
  const [state, formAction, pending] = useActionState<PayFormState, FormData>(payAction, null);

  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col items-start gap-2">
      <input type="hidden" name="bookingId" value={bookingId} />
      {state && <FieldError>{state.message}</FieldError>}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Opening the payment page…" : `Pay ${formatBdt(priceBdt)}`}
      </Button>
    </form>
  );
}
