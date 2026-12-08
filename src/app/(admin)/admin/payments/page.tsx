import type { Metadata } from "next";
import { PaymentDecisionForm } from "@/components/admin/payment-decision-form";
import { Badge } from "@/components/ui/badge";
import { formatBdt } from "@/lib/money";
import { formatDay } from "@/lib/time";
import { listPaymentsToCheck, PAYMENT_DONE } from "@/server/admin/payments";

export const metadata: Metadata = { title: "Payments to check · TutorSpace" };

type Row = Awaited<ReturnType<typeof listPaymentsToCheck>>[number];

// What the admin is asked to decide, by why the payment is here.
function reviewFor(payment: Row) {
  if (payment.refundStatus === "NEEDS_REVIEW") {
    return {
      badge: "Refund unclear",
      why: payment.refundNote ?? "We don't know whether this refund went through.",
      choices: [
        {
          decision: "mark-refunded" as const,
          label: "It was refunded",
          ask: "Mark this refund as done? Only do this after seeing it in the SSLCommerz panel.",
        },
        {
          decision: "send-again" as const,
          label: "Send the refund again",
          ask: "Send this refund again? Only do this after checking the SSLCommerz panel shows NO refund for it, or the student is paid twice.",
          danger: true,
        },
      ],
    };
  }
  if (payment.refundStatus === "FAILED") {
    return {
      badge: "Refund refused",
      why: payment.refundNote ?? "SSLCommerz refused the refund.",
      choices: [{ decision: "send-again" as const, label: "Send the refund again", ask: "Send this refund to SSLCommerz again?" }],
    };
  }
  return {
    badge: "Marked risky",
    why: "SSLCommerz's fraud check marked this payment risky, so no seat was given. Accept it (the seat is booked if one is still free; otherwise it is refunded) or refund it.",
    choices: [
      { decision: "accept" as const, label: "Accept payment", ask: "Accept this payment and give the student the seat if one is free?" },
      { decision: "refund" as const, label: "Refund", ask: "Refund this payment in full?", danger: true },
    ],
  };
}

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // listPaymentsToCheck checks the admin role itself.
  const payments = await listPaymentsToCheck();
  const { done } = await searchParams;
  const note = typeof done === "string" && Object.hasOwn(PAYMENT_DONE, done) ? PAYMENT_DONE[done as keyof typeof PAYMENT_DONE] : null;
  return (
    <>
      {note && (
        <p role="status" className="font-semibold text-success">
          {note}
        </p>
      )}
      <h1 className="text-4xl font-extrabold tracking-tight">Payments to check</h1>
      <p className="max-w-2xl text-muted-foreground">
        Everything else about money runs by itself. These need a person: a payment SSLCommerz marked risky, or a refund
        whose result we don&apos;t know. Check the SSLCommerz merchant panel before deciding.
      </p>
      {payments.length === 0 ? (
        <p className="max-w-2xl rounded-xl bg-card p-5 text-muted-foreground">Nothing to check.</p>
      ) : (
        <ul className="flex max-w-2xl flex-col gap-3">
          {payments.map((payment) => {
            const review = reviewFor(payment);
            return (
              <li key={payment.id} className="flex flex-col gap-2 rounded-xl bg-card p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="warning">{review.badge}</Badge>
                  <span className="font-heading text-2xl font-bold tabular-nums">{formatBdt(payment.amountBdt)}</span>
                </div>
                <span>
                  {payment.booking.student.name} · {payment.booking.class.title} ({formatDay(payment.booking.class.startsAt)})
                </span>
                <span className="text-sm text-faint tabular-nums">
                  tran_id {payment.tranId}
                  {payment.refundTransId && ` · refund_trans_id ${payment.refundTransId}`}
                  {payment.refundRefId && ` · refund_ref_id ${payment.refundRefId}`}
                </span>
                <p className="text-muted-foreground">{review.why}</p>
                <PaymentDecisionForm paymentId={payment.id} choices={review.choices} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
