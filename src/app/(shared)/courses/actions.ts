"use server";

import { revalidatePath } from "next/cache";
import { deleteAnnouncement, postAnnouncement } from "@/server/announcements/announcements";
import { gradeSubmission, submitWork } from "@/server/homework/homework";
import { addPdf, deleteMaterial, renameMaterial } from "@/server/materials/materials";

// The course space's buttons. Every rule (who may do it, and what is allowed) is checked in
// src/server; these only pass the form on and refresh the page afterwards.

export type ActionState = { ok: true } | { ok: false; message: string } | null;
const text = (form: FormData, name: string) => String(form.get(name) ?? "");

function refreshCourse(courseId: string) {
  revalidatePath(`/courses/${courseId}`, "layout");
}

// Called by the upload form after the browser has put the PDF on Cloudinary.
export async function addPdfAction(courseId: unknown, title: unknown, fileUrl: unknown): Promise<ActionState> {
  if (typeof courseId !== "string") return { ok: false, message: "Reload the page and try again." };
  const result = await addPdf(courseId, { title, fileUrl });
  if (!result.ok) return result;
  refreshCourse(courseId);
  return { ok: true };
}

export async function renameMaterialAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await renameMaterial(text(form, "materialId"), form.get("title"));
  if (!result.ok) return result;
  refreshCourse(result.courseId);
  return { ok: true };
}

export async function deleteMaterialAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await deleteMaterial(text(form, "materialId"));
  if (!result.ok) return result;
  refreshCourse(result.courseId);
  return { ok: true };
}

export async function postAnnouncementAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const courseId = text(form, "courseId");
  const result = await postAnnouncement(courseId, form.get("body"));
  if (!result.ok) return result;
  refreshCourse(courseId);
  return { ok: true };
}

export async function deleteAnnouncementAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await deleteAnnouncement(text(form, "announcementId"));
  if (!result.ok) return result;
  refreshCourse(result.courseId);
  return { ok: true };
}

// Called by the hand-in form after the browser has put the file on Cloudinary.
export async function submitWorkAction(
  homeworkId: unknown,
  fileUrl: unknown,
  fileName: unknown,
  note: unknown,
): Promise<ActionState> {
  if (typeof homeworkId !== "string") return { ok: false, message: "Reload the page and try again." };
  const result = await submitWork(homeworkId, { fileUrl, fileName, note });
  if (!result.ok) return result;
  refreshCourse(result.courseId);
  revalidatePath("/student/homework");
  return { ok: true };
}

export async function gradeAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await gradeSubmission(text(form, "submissionId"), {
    points: form.get("points"),
    feedback: form.get("feedback"),
    seenSubmittedAt: form.get("seenSubmittedAt"),
  });
  if (!result.ok) return result;
  refreshCourse(result.courseId);
  return { ok: true };
}
