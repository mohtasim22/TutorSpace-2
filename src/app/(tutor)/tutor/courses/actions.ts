"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createCourse, setCourseArchived, updateCourse, type CourseResult } from "@/server/courses/courses";

export type CourseFormState = CourseResult | null;

// Called by the course form, for a new course or an edit (the form sends courseId when editing).
// Every rule lives in src/server/courses.
export async function saveCourseAction(_prev: CourseFormState, form: FormData): Promise<CourseFormState> {
  const courseId = form.get("courseId");
  const values = { title: form.get("title"), subject: form.get("subject"), description: form.get("description") };
  const result =
    typeof courseId === "string" && courseId ? await updateCourse(courseId, values) : await createCourse(values);
  if (!result.ok) return result;
  revalidatePath("/tutor/courses", "layout");
  redirect(`/tutor/courses/${result.id}?saved=1`);
}

// The Archive / Restore button on a course page.
export async function setCourseArchivedAction(form: FormData) {
  const result = await setCourseArchived(String(form.get("courseId") ?? ""), form.get("archived") === "true");
  if (result.ok) revalidatePath("/tutor/courses", "layout");
}