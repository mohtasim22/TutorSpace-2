"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClass, deleteClass, updateClass, type ClassResult } from "@/server/classes/classes";

export type ClassFormState = ClassResult | null;

// Called by the class form: a new class on a course, or an edit (the form sends classId).
// Every rule lives in src/server/classes.
export async function saveClassAction(_prev: ClassFormState, form: FormData): Promise<ClassFormState> {
  const values = {
    title: form.get("title"),
    description: form.get("description") ?? "",
    startsAt: form.get("startsAt"),
    durationMinutes: form.get("durationMinutes"),
    capacity: form.get("capacity"),
    priceBdt: form.get("priceBdt"),
  };
  const classId = form.get("classId");
  const result =
    typeof classId === "string" && classId
      ? await updateClass(classId, values)
      : await createClass(String(form.get("courseId") ?? ""), values);
  if (!result.ok) return result;
  revalidatePath("/tutor", "layout");
  redirect(`/tutor/courses/${result.courseId}?saved=class`);
}

export async function deleteClassAction(_prev: ClassFormState, form: FormData): Promise<ClassFormState> {
  const result = await deleteClass(String(form.get("classId") ?? ""));
  if (!result.ok) return result;
  revalidatePath("/tutor", "layout");
  redirect(`/tutor/courses/${result.courseId}?saved=deleted`);
}