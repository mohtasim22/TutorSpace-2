"use client";

import { startTransition, useActionState } from "react";
import type { ActionState } from "@/app/(shared)/quizzes/actions";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";

// One button that sends a server action (make a summary, make a quiz, share a quiz, ...).
// While it works the button says what is happening; asking Claude takes up to a minute, so the
// label says so instead of looking stuck. A refusal is shown as the server wrote it.
export function ActionButton({
  action,
  fields,
  label,
  pendingLabel,
  doneLabel,
  variant = "secondary",
  size,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  fields: Record<string, string>;
  label: string;
  pendingLabel: string;
  doneLabel?: string;
  variant?: "default" | "secondary" | "soft" | "ghost";
  size?: "default" | "sm" | "lg";
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, null);
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col items-start gap-2">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>
        {pending ? pendingLabel : label}
      </Button>
      {pending && pendingLabel.includes("minute") && (
        <p role="status" className="text-sm text-muted-foreground">
          Keep this page open. Claude is reading the PDF.
        </p>
      )}
      {state?.ok === false && <FieldError>{state.message}</FieldError>}
      {state?.ok && doneLabel && (
        <p role="status" className="font-semibold text-success">
          {doneLabel}
        </p>
      )}
    </form>
  );
}
