"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveMyTutorProfile, type SaveResult } from "@/server/tutors/profile";

export type ProfileFormState = SaveResult | null;

// Called by the profile form. It only turns the form into plain values;
// every rule lives in saveMyTutorProfile. A refused save goes back to the form
// with its errors; an accepted one goes to the profile page.
export async function saveProfileAction(_prev: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const result = await saveMyTutorProfile({
    displayName: form.get("displayName"),
    headline: form.get("headline"),
    bio: form.get("bio"),
    qualification: form.get("qualification"),
    subjects: form.getAll("subjects"),
  });
  if (!result.ok) return result;
  revalidatePath("/tutor", "layout");
  redirect("/tutor/profile?saved=1");
}