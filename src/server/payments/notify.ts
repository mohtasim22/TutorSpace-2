import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { refundStartedEmail, sendEmail } from "@/lib/email";
import { formatBdt } from "@/lib/money";

export type RefundReason = "late-payment" | "cancelled-by-tutor" | "cancelled-by-admin";

// Tells the student their money is coming back. Sent after the reply, so nobody waits for the
// mail server; the refund is already recorded, so a failed email is only logged.
export function emailRefundStarted(paymentId: string, reason: RefundReason) {
  after(async () => {
    try {
      const payment = await db.payment.findUnique({
        where: { id: paymentId },
        select: {
          amountBdt: true,
          booking: { select: { student: { select: { name: true, email: true } }, class: { select: { title: true } } } },
        },
      });
      if (!payment) return;
      const { student, class: item } = payment.booking;
      const why =
        reason === "late-payment"
          ? `Your payment for "${item.title}" arrived after the last seat was taken.`
          : `Your booking for "${item.title}" was cancelled by ${reason === "cancelled-by-tutor" ? "the tutor" : "an admin"}.`;
      const message = refundStartedEmail(student.name, why, formatBdt(payment.amountBdt), `${process.env.BETTER_AUTH_URL}/student/bookings`);
      await sendEmail({ to: student.email, ...message });
    } catch (error) {
      console.error("Refund email was not sent:", error);
    }
  });
}
