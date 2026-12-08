"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { decidePayment, type PaymentDecision, type PaymentDecisionResult } from "@/server/admin/payments";

export type PaymentDecisionState = PaymentDecisionResult | null;

const DECISIONS: PaymentDecision[] = ["accept", "refund", "mark-refunded", "send-again"];

// Called by the buttons on "Payments to check". Every rule lives in decidePayment (admin only).
export async function paymentDecisionAction(_prev: PaymentDecisionState, form: FormData): Promise<PaymentDecisionState> {
  const decision = DECISIONS.find((d) => d === form.get("decision"));
  if (!decision) return { ok: false, message: "Unknown action." };
  const result = await decidePayment(String(form.get("paymentId") ?? ""), decision);
  revalidatePath("/", "layout");
  // Done: the payment usually leaves the list, so the result is shown at the top of the page.
  if (result.ok) redirect(`/admin/payments?done=${result.done}`);
  return result;
}
