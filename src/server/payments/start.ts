import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";
import { createSession, paymentConfig } from "@/server/payments/sslcommerz";

export type StartResult = { ok: true; gatewayUrl: string } | { ok: false; message: string };

// Our id for one trip to the payment page: "TS" + 26 random characters = 28, under the
// gateway's limit of 30. A retry gets a new one; the database refuses a repeat.
export function newTranId(): string {
  return `TS${randomUUID().replaceAll("-", "").slice(0, 26)}`;
}

// Sends a student from their held seat to the SSLCommerz payment page.
// Order: whose booking and is it payable → payments set up → open the page.
export async function startPayment(bookingId: string, now = new Date()): Promise<StartResult> {
  const user = await requireRole("STUDENT");
  // Only the student's own booking: someone else's id matches nothing.
  const booking = await db.booking.findFirst({
    where: { id: bookingId, studentId: user.id },
    select: {
      status: true,
      holdExpiresAt: true,
      priceBdt: true,
      class: { select: { title: true } },
      student: { select: { name: true, email: true, phone: true } },
    },
  });
  if (!booking) return { ok: false, message: "Booking not found." };
  if (booking.status === "CONFIRMED") return { ok: false, message: "This seat is already paid for." };
  if (booking.status !== "HELD" || booking.holdExpiresAt <= now) {
    return { ok: false, message: "Your hold has run out. Book again if a seat is free." };
  }
  if (!booking.student.phone) return { ok: false, message: "Add your mobile number by booking again." };

  const config = paymentConfig();
  if (!config) return { ok: false, message: "Online payment isn't available right now. Please try again later." };

  // The Payment row is saved before the gateway is called, so whatever the gateway reports
  // about this tran_id later (even if the student never comes back) finds its booking.
  const tranId = newTranId();
  await db.payment.create({
    data: { bookingId, tranId, amountBdt: booking.priceBdt },
    select: { id: true },
  });

  const session = await createSession(config, {
    tranId,
    amountBdt: booking.priceBdt,
    productName: `Seat in ${booking.class.title}`,
    customer: { name: booking.student.name, email: booking.student.email, phone: booking.student.phone },
  });
  if (!session.ok) {
    // The seat stays held; the student can press Pay again while the hold lasts.
    console.error(`SSLCommerz session refused for ${tranId}: ${session.reason}`);
    return { ok: false, message: "The payment page couldn't be opened. Please try again." };
  }
  return { ok: true, gatewayUrl: session.gatewayUrl };
}
