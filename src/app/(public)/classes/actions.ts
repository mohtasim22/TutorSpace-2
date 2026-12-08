"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { bookSeat, type BookResult } from "@/server/booking/book";
import { startPayment } from "@/server/payments/start";

export type BookFormState = BookResult | null;
export type PayFormState = { ok: false; message: string } | null;

// Called by the Book a seat form. Every rule lives in src/server/booking and src/server/payments.
export async function bookSeatAction(_prev: BookFormState, form: FormData): Promise<BookFormState> {
  const classId = String(form.get("classId") ?? "");
  const result = await bookSeat(classId, { phone: form.get("phone") });
  if (!result.ok) return result;
  revalidatePath(`/classes/${classId}`);
  // Seat held: straight on to the payment page. If it can't open, the seat stays held and
  // the class page offers Pay again.
  const payment = await startPayment(result.bookingId);
  redirect(payment.ok ? payment.gatewayUrl : `/classes/${classId}?payment=unavailable`);
}

// The Pay button on a held seat.
export async function payAction(_prev: PayFormState, form: FormData): Promise<PayFormState> {
  const payment = await startPayment(String(form.get("bookingId") ?? ""));
  if (!payment.ok) return payment;
  redirect(payment.gatewayUrl);
}
