"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createHomework, deleteHomework, updateHomework, type HomeworkResult } from "@/server/homework/homework";

export type HomeworkFormState = HomeworkResult | null;

// Called by the homework form: new homework on a course, or an edit (the form sends homeworkId).
// Every rule lives in src/server/homework.
export async function saveHomeworkAction(_prev: HomeworkFormState, form: FormData): Promise<HomeworkFormState> {
  const values = {
    title: form.get("title"),
    instructions: form.get("instructions"),
    dueAt: form.get("dueAt"),
    maxPoints: form.get("maxPoints"),
  };
  const homeworkId = form.get("homeworkId");
  const result =
    typeof homeworkId === "string" && homeworkId
      ? await updateHomework(homeworkId, values)
      : await createHomework(String(form.get("courseId") ?? ""), values);
  if (!result.ok) return result;
  revalidatePath(`/courses/${result.courseId}`, "layout");
  revalidatePath("/student/homework");
  redirect(`/courses/${result.courseId}/homework/${result.id}`);
}

export async function deleteHomeworkAction(_prev: HomeworkFormState, form: FormData): Promise<HomeworkFormState> {
  const result = await deleteHomework(String(form.get("homeworkId") ?? ""));
  if (!result.ok) return result;
  revalidatePath(`/courses/${result.courseId}`, "layout");
  revalidatePath("/student/homework");
  redirect(`/courses/${result.courseId}?saved=homework-deleted#homework`);
}
