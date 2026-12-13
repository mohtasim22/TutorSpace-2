"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { bookSeat, type BookResult } from "@/server/booking/book";
import { cancelBooking, type CancelResult } from "@/server/booking/cancel";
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

export type CancelFormState = CancelResult | null;

// One Cancel action for students, tutors and admins: cancelBooking reads the role
// from the session and applies the refund rule itself. The form only says which booking, and
// for a student, the refund terms they were shown. Afterwards the student goes to My classes
// and the tutor back to the class, where the result is shown.
export async function cancelBookingAction(_prev: CancelFormState, form: FormData): Promise<CancelFormState> {
  const shown = form.get("expectRefund");
  const expectRefund = shown === "yes" ? true : shown === "no" ? false : null;
  const result = await cancelBooking(String(form.get("bookingId") ?? ""), expectRefund);
  if (!result.ok) return result;
  revalidatePath("/", "layout");
  redirect(
    result.by === "TUTOR"
      ? `/tutor/classes/${result.classId}/edit?cancelled=${result.refund}`
      : result.by === "ADMIN"
        ? `/admin/classes/${result.classId}?cancelled=${result.refund}`
        : `/student/bookings?cancelled=${result.refund}`,
  );
}
