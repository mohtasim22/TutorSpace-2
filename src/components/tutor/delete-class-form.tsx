"use client";

import { startTransition, useActionState } from "react";
import { deleteClassAction, type ClassFormState } from "@/app/(tutor)/tutor/classes/actions";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";

export function DeleteClassForm({ classId }: { classId: string }) {
  const [state, formAction, pending] = useActionState<ClassFormState, FormData>(deleteClassAction, null);

  // Ask first: a deleted class can't be brought back.
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!window.confirm("Delete this class? This can't be undone.")) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col items-start gap-2">
      <input type="hidden" name="classId" value={classId} />
      {state?.ok === false && <FieldError>{state.message}</FieldError>}
      <Button type="submit" size="lg" variant="destructive" disabled={pending}>
        {pending ? "Deleting…" : "Delete class"}
      </Button>
    </form>
  );
}