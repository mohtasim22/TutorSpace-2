"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { submitWorkAction } from "@/app/(shared)/courses/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MAX_FILE_BYTES, uploadToCloudinary } from "@/lib/cloudinary";

const TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
type State = { kind: "idle" | "uploading" | "saved" } | { kind: "error"; message: string };

// A student hands in their work (a PDF or a photo of it), or replaces it until it is graded.
// The browser uploads the file to our Cloudinary account; the server checks the access, the
// file itself and the grade lock before saving.
export function SubmitWorkForm({ homeworkId, replacing }: { homeworkId: string; replacing: boolean }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) return setState({ kind: "error", message: "Choose a file." });
    if (!TYPES.includes(file.type)) {
      return setState({ kind: "error", message: "Only a PDF or a picture (PNG, JPG or WebP) can be handed in." });
    }
    if (file.size > MAX_FILE_BYTES) return setState({ kind: "error", message: "The file is larger than 10 MB." });

    setState({ kind: "uploading" });
    const uploaded = await uploadToCloudinary(file, file.name, "tutorspace/homework");
    if (!uploaded.ok) return setState({ kind: "error", message: uploaded.message });
    const result = await submitWorkAction(homeworkId, uploaded.url, file.name, String(data.get("note") ?? ""));
    if (!result?.ok) return setState({ kind: "error", message: result?.message ?? "Your work couldn't be handed in." });
    form.current?.reset();
    setState({ kind: "saved" });
    router.refresh();
  }

  const busy = state.kind === "uploading";
  return (
    <form ref={form} onSubmit={onSubmit} className="flex flex-col gap-4 rounded-xl bg-card p-5" noValidate>
      <h2 className="font-heading text-xl font-bold">{replacing ? "Replace your work" : "Hand in your work"}</h2>
      <Field>
        <FieldLabel htmlFor="work-file">Your file</FieldLabel>
        <Input id="work-file" name="file" type="file" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp" />
        <FieldDescription>A PDF, or a photo of your work (PNG, JPG or WebP). At most 10 MB.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="work-note">A note to your tutor (optional)</FieldLabel>
        <Textarea id="work-note" name="note" rows={2} maxLength={1000} />
      </Field>
      {state.kind === "error" && <FieldError>{state.message}</FieldError>}
      {state.kind === "saved" && (
        <p role="status" className="font-semibold text-success">
          Handed in. Your tutor is notified.
        </p>
      )}
      <Button type="submit" size="lg" className="self-start" disabled={busy}>
        {busy ? "Uploading…" : replacing ? "Replace my work" : "Hand in"}
      </Button>
    </form>
  );
}
