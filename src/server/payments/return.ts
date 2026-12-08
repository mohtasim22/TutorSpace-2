import "server-only";
import { db } from "@/lib/db";
import { confirmPayment } from "@/server/payments/confirm";

// What the student is told on the class page, picked from the payment's real status.
const NOTE_FOR_STATUS = { STARTED: "checking", PAID: "paid", PAID_NO_SEAT: "no-seat", RISKY: "review" } as const;

// Where the browser goes after the payment page. SSLCommerz posts back here; of the posted
// fields only val_id is used, and only to ask the Validation API (the same confirm as the
// IPN). A fail or cancel changes nothing.
export async function paymentReturnPath(
  fields: { tranId: string; valId: string },
  result: string | null,
): Promise<string> {
  const { tranId, valId } = fields;
  if (result === "success" && valId) await confirmPayment(valId);

  const payment =
    tranId.length > 0 && tranId.length <= 30
      ? await db.payment.findUnique({
          where: { tranId },
          select: { status: true, booking: { select: { classId: true } } },
        })
      : null;
  if (!payment) return "/student";
  const note = result === "success" ? NOTE_FOR_STATUS[payment.status] : "not-completed";
  return `/classes/${payment.booking.classId}?payment=${note}`;
}

