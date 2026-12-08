import "server-only";
import { db } from "@/lib/db";

// Where the browser goes after the payment page. SSLCommerz posts back here, but the
// posted fields are never trusted to change anything: this only finds the class page to
// show. (Confirming a payment is a separate step that asks SSLCommerz itself.)
export async function paymentReturnPath(tranId: string, result: string | null): Promise<string> {
  const payment =
    tranId.length > 0 && tranId.length <= 30
      ? await db.payment.findUnique({ where: { tranId }, select: { booking: { select: { classId: true } } } })
      : null;
  if (!payment) return "/student";
  const note = result === "success" ? "checking" : "not-completed";
  return `/classes/${payment.booking.classId}?payment=${note}`;
}
