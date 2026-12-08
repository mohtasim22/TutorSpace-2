import type { NextRequest } from "next/server";
import { confirmPayment } from "@/server/payments/confirm";

// The IPN: SSLCommerz's server tells ours about a payment, even if the student's browser never
// comes back. Only the val_id is taken from it; confirmPayment asks the Validation API what it
// means. The answer is always a plain 200, so a caller learns nothing about our records.
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const valId = form?.get("val_id");
  if (typeof valId === "string" && valId) {
    const { outcome } = await confirmPayment(valId);
    console.log(`IPN handled: ${outcome}`);
  }
  return new Response("OK", { status: 200 });
}
