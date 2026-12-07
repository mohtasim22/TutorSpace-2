"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { bookSeat, type BookResult } from "@/server/booking/book";

export type BookFormState = BookResult | null;

// Called by the Book a seat form. Every rule lives in src/server/booking.
export async function bookSeatAction(_prev: BookFormState, form: FormData): Promise<BookFormState> {
  const classId = String(form.get("classId") ?? "");
  const result = await bookSeat(classId, { phone: form.get("phone") });
  if (!result.ok) return result;
  revalidatePath(`/classes/${classId}`);
  redirect(`/classes/${classId}`);
}
