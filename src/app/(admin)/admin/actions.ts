"use server";

import { revalidatePath } from "next/cache";
import { setCourseStatusByAdmin } from "@/server/admin/courses";
import { setReviewStatus } from "@/server/admin/reviews";
import { setUserStatus } from "@/server/admin/users";

// The admin's buttons for users, courses and reviews. Every rule (admin only, not yourself,
// not another admin, the rating lock) is checked in src/server/admin.

export type AdminActionState = { ok: true } | { ok: false; message: string } | null;
const text = (form: FormData, name: string) => String(form.get(name) ?? "");

export async function setUserStatusAction(_prev: AdminActionState, form: FormData): Promise<AdminActionState> {
  const result = await setUserStatus(text(form, "userId"), form.get("status"));
  if (!result.ok) return result;
  revalidatePath("/", "layout"); // a suspended tutor also leaves the public pages
  return { ok: true };
}

export async function setCourseStatusAction(_prev: AdminActionState, form: FormData): Promise<AdminActionState> {
  const result = await setCourseStatusByAdmin(text(form, "courseId"), form.get("status"));
  if (!result.ok) return result;
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setReviewStatusAction(_prev: AdminActionState, form: FormData): Promise<AdminActionState> {
  const result = await setReviewStatus(text(form, "reviewId"), form.get("status"));
  if (!result.ok) return result;
  revalidatePath("/", "layout"); // the tutor's page and Find a tutor show the new rating
  return { ok: true };
}
