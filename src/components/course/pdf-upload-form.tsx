"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { addPdfAction } from "@/app/(shared)/courses/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MAX_FILE_BYTES, uploadToCloudinary } from "@/lib/cloudinary";

type State = { kind: "idle" | "uploading" | "saved" } | { kind: "error"; message: string };

// The tutor adds a PDF to the course notes:
// 1. the browser uploads it to our Cloudinary account; 2. the server checks who is asking and
// the file itself (ours, really a PDF, at most 10 MB), then saves it and tells the students.
export function PdfUploadForm({ courseId }: { courseId: string }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    const title = String(data.get("title") ?? "");
    // Quick checks here save a wasted upload; the server checks again for itself.
    if (!(file instanceof File) || file.size === 0) return setState({ kind: "error", message: "Choose a PDF file." });
    if (file.type !== "application/pdf") return setState({ kind: "error", message: "Only a PDF file can be added here." });
    if (file.size > MAX_FILE_BYTES) return setState({ kind: "error", message: "The file is larger than 10 MB." });
    if (title.trim().length < 3) return setState({ kind: "error", message: "Give the file a title of at least 3 characters." });

    setState({ kind: "uploading" });
    const uploaded = await uploadToCloudinary(file, file.name, "tutorspace/notes");
    if (!uploaded.ok) return setState({ kind: "error", message: uploaded.message });
    const result = await addPdfAction(courseId, title, uploaded.url);
    if (!result?.ok) return setState({ kind: "error", message: result?.message ?? "The file couldn't be added." });
    form.current?.reset();
    setState({ kind: "saved" });
    router.refresh();
  }

  const busy = state.kind === "uploading";
  return (
    <form ref={form} onSubmit={onSubmit} className="flex flex-col gap-4 rounded-xl bg-card p-5" noValidate>
      <h3 className="font-bold">Add a PDF</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="pdf-title">Title</FieldLabel>
          <Input id="pdf-title" name="title" maxLength={120} placeholder="for example Chapter 3 notes" />
        </Field>
        <Field>
          <FieldLabel htmlFor="pdf-file">PDF file</FieldLabel>
          <Input id="pdf-file" name="file" type="file" accept="application/pdf,.pdf" />
          <FieldDescription>At most 10 MB. Students in the course are notified.</FieldDescription>
        </Field>
      </div>
      {state.kind === "error" && <FieldError>{state.message}</FieldError>}
      {state.kind === "saved" && (
        <p role="status" className="font-semibold text-success">
          Added to the course notes.
        </p>
      )}
      <Button type="submit" variant="secondary" className="self-start" disabled={busy}>
        {busy ? "Uploading…" : "Add PDF"}
      </Button>
    </form>
  );
}
