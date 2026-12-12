"use client";

import { startTransition, useActionState, useState } from "react";
import type { ActionState } from "@/app/(shared)/courses/actions";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";

// A delete in two steps: "Delete" asks first, and only "Yes, delete" sends it.
export function ConfirmDelete({
  action,
  fields,
  question,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  fields: Record<string, string>;
  question: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, null);

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Delete
      </Button>
    );
  }
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2 rounded-lg bg-raised p-3">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <p className="font-semibold">{question}</p>
      {state?.ok === false && <FieldError>{state.message}</FieldError>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" size="sm" disabled={pending}>
          {pending ? "Deleting…" : "Yes, delete"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          Keep it
        </Button>
      </div>
    </form>
  );
}
