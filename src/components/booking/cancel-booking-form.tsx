"use client";

import { startTransition, useActionState, useState } from "react";
import { cancelBookingAction, type CancelFormState } from "@/app/(public)/classes/actions";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { formatBdt } from "@/lib/money";

type Props =
  | { who: "student"; bookingId: string; paid: false }
  | { who: "student"; bookingId: string; paid: true; refund: boolean; timeChanged: boolean; amountBdt: number }
  | { who: "tutor"; bookingId: string; studentName: string; amountBdt: number }
  | { who: "admin"; bookingId: string; studentName: string; amountBdt: number; paid: boolean };

// Cancel a booking in two steps: the button opens the terms (refund or not, worked out on the
// server), and only "Yes, cancel" sends it. The server checks the terms again when it runs, and
// on success moves on to a page that says what happened (see CANCEL_NOTES).
export function CancelBookingForm(props: Props) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<CancelFormState, FormData>(cancelBookingAction, null);

  if (!open) {
    return (
      <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => setOpen(true)}>
        Cancel booking
      </Button>
    );
  }

  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }
  const expectRefund = props.who === "student" && props.paid ? (props.refund ? "yes" : "no") : "";

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-lg bg-raised p-4">
      <input type="hidden" name="bookingId" value={props.bookingId} />
      <input type="hidden" name="expectRefund" value={expectRefund} />
      <p className="font-semibold">{terms(props)}</p>
      {state && !state.ok && <FieldError>{state.message}</FieldError>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="destructive" size="sm" disabled={pending}>
          {pending ? "Cancelling…" : "Yes, cancel"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          {props.who === "student" ? "Keep my seat" : "Keep it"}
        </Button>
      </div>
    </form>
  );
}

function terms(props: Props): string {
  if (props.who === "tutor") {
    return `${props.studentName} gets ${formatBdt(props.amountBdt)} back in full and an email. The seat opens for others.`;
  }
  if (props.who === "admin") {
    return props.paid
      ? `${props.studentName} gets ${formatBdt(props.amountBdt)} back in full and an email. The seat opens for others.`
      : `${props.studentName} hasn't paid, so the seat is simply given back.`;
  }
  if (!props.paid) return "This gives the seat back. You haven't paid, so there is nothing to refund.";
  if (props.timeChanged) {
    return `You get ${formatBdt(props.amountBdt)} back in full, because the tutor changed the class's time.`;
  }
  return props.refund
    ? `You get ${formatBdt(props.amountBdt)} back in full, because the class is 24 hours or more away.`
    : `No refund: the class starts in less than 24 hours, so the ${formatBdt(props.amountBdt)} you paid is not returned.`;
}
