"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { makeQuiz } from "@/server/ai/quiz";
import { makeSummary } from "@/server/ai/summary";
import {
  deleteQuiz,
  materialLink,
  publishQuiz,
  reportProblem,
  unpublishQuiz,
  updateCourseQuiz,
} from "@/server/quizzes/quizzes";

// The AI study tools' buttons. Every rule (who may, AI set up, the hourly limit) is checked in
// src/server; these pass the form on and refresh or move to the right page afterwards.

export type ActionState = { ok: true } | { ok: false; message: string } | null;
const text = (form: FormData, name: string) => String(form.get(name) ?? "");

function refresh(courseId: string, materialId: string) {
  revalidatePath(materialLink(courseId, materialId));
}

export async function makeSummaryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const materialId = text(form, "materialId");
  const result = await makeSummary(materialId, { regenerate: text(form, "regenerate") === "1" });
  if (!result.ok) return { ok: false, message: result.message };
  revalidatePath("/courses/[id]/materials/[materialId]", "page");
  return { ok: true };
}

export async function makeQuizAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await makeQuiz(text(form, "materialId"));
  if (!result.ok) return result;
  redirect(`/quizzes/${result.quizId}`);
}

export async function updateQuizAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const quizId = text(form, "quizId");
  const result = await updateCourseQuiz(quizId, form);
  if (!result.ok) return result;
  refresh(result.courseId, result.materialId);
  redirect(`/quizzes/${quizId}?saved=1`);
}

export async function publishQuizAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await publishQuiz(text(form, "quizId"));
  if (!result.ok) return result;
  refresh(result.courseId, result.materialId);
  revalidatePath(`/quizzes/${text(form, "quizId")}`);
  return { ok: true };
}

export async function unpublishQuizAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await unpublishQuiz(text(form, "quizId"));
  if (!result.ok) return result;
  refresh(result.courseId, result.materialId);
  revalidatePath(`/quizzes/${text(form, "quizId")}`);
  return { ok: true };
}

export async function deleteQuizAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await deleteQuiz(text(form, "quizId"));
  if (!result.ok) return result;
  refresh(result.courseId, result.materialId);
  redirect(materialLink(result.courseId, result.materialId));
}

export async function reportProblemAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await reportProblem(text(form, "quizId"), {
    questionNumber: form.get("questionNumber"),
    note: form.get("note") ?? undefined,
  });
  if (!result.ok) return result;
  return { ok: true };
}
