"use server";

import { revalidatePath } from "next/cache";
import { reviewTutor, type ReviewResult } from "@/server/admin/tutors";

export type ReviewFormState = ReviewResult | null;

// Called by the review form. It only turns the form into plain values;
// every rule lives in reviewTutor.
export async function reviewTutorAction(_prev: ReviewFormState, form: FormData): Promise<ReviewFormState> {
  const result = await reviewTutor({
    profileId: form.get("profileId"),
    seenAt: form.get("seenAt"),
    decision: form.get("decision"),
    note: form.get("note"),
  });
  if (result.ok) revalidatePath("/admin", "layout");
  return result;
}