"use client";

import { startTransition, useActionState, useState } from "react";
import { renameMaterialAction, type ActionState } from "@/app/(shared)/courses/actions";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

// The tutor renames a file in the course notes.
export function RenameMaterial({ materialId, title }: { materialId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (prev, data) => {
    const result = await renameMaterialAction(prev, data);
    if (result?.ok) setOpen(false);
    return result;
  }, null);

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Rename
      </Button>
    );
  }
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }
  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-2 rounded-lg bg-raised p-3">
      <input type="hidden" name="materialId" value={materialId} />
      <label htmlFor={`rename-${materialId}`} className="font-semibold">
        New title
      </label>
      <Input id={`rename-${materialId}`} name="title" defaultValue={title} maxLength={120} />
      {state?.ok === false && <FieldError>{state.message}</FieldError>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save title"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
