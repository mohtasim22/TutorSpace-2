"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveReview } from "@/server/reviews/reviews";

export type ReviewFormState = { ok: false; message: string } | null;

// "Save review": every rule (own paid booking, class over, 1 to 5 stars) is in src/server/reviews.
export async function saveReviewAction(_prev: ReviewFormState, form: FormData): Promise<ReviewFormState> {
  const result = await saveReview(String(form.get("bookingId") ?? ""), {
    rating: form.get("rating"),
    comment: form.get("comment") ?? "",
  });
  if (!result.ok) return result;
  revalidatePath("/student/bookings");
  revalidatePath("/tutors", "layout");
  redirect("/student/bookings?saved=review");
}
