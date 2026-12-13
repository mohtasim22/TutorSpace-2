"use client";

import { startTransition, useActionState, useState } from "react";
import type { AdminActionState } from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";

// An admin button in two steps: the button says what it does, then a short explanation and
// "Yes, …" sends it. A refusal from the server is shown as it was written.
export function ConfirmAction({
  action,
  fields,
  label,
  question,
  confirmLabel,
  danger = false,
}: {
  action: (prev: AdminActionState, form: FormData) => Promise<AdminActionState>;
  fields: Record<string, string>;
  label: string;
  question: string;
  confirmLabel: string;
  danger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, null);

  if (!open) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
          {label}
        </Button>
        {state?.ok === false && <FieldError>{state.message}</FieldError>}
      </div>
    );
  }
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
    setOpen(false);
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2 rounded-lg bg-raised p-3">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <p className="font-semibold">{question}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={danger ? "destructive" : "default"} size="sm" disabled={pending}>
          {confirmLabel}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          Keep it
        </Button>
      </div>
    </form>
  );
}
