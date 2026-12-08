"use client";

import { startTransition, useActionState } from "react";
import { paymentDecisionAction, type PaymentDecisionState } from "@/app/(admin)/admin/payments/actions";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";

type Choice = { decision: "accept" | "refund" | "mark-refunded" | "send-again"; label: string; ask: string; danger?: boolean };

// The admin's buttons for one payment. Each asks first, as none of them can be undone.
export function PaymentDecisionForm({ paymentId, choices }: { paymentId: string; choices: Choice[] }) {
  const [state, formAction, pending] = useActionState<PaymentDecisionState, FormData>(paymentDecisionAction, null);

  function decide(choice: Choice) {
    if (!window.confirm(choice.ask)) return;
    const form = new FormData();
    form.set("paymentId", paymentId);
    form.set("decision", choice.decision);
    startTransition(() => formAction(form));
  }

  return (
    <div className="flex flex-col gap-2">
      {state && !state.ok && <FieldError>{state.message}</FieldError>}
      <div className="flex flex-wrap gap-3">
        {choices.map((choice) => (
          <Button
            key={choice.decision}
            type="button"
            size="sm"
            variant={choice.danger ? "destructive" : "secondary"}
            disabled={pending}
            onClick={() => decide(choice)}
          >
            {choice.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
