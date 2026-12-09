"use client";

import { useActionState, useEffect } from "react";
import { bookSavingsPaymentAction } from "@/actions/savings-plans";
import { ActionStateAlert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { inputStyles, labelStyles } from "@/components/ui/form-field";
import { Popup } from "@/components/ui/popup";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormatter, useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import { savingsFeeCents } from "@/lib/savings-plans";

/** "Eingang erfassen": the standing-order payment arrived; book and confirm it with its receipt date. */
export function SavingsPaymentButton({ planId, investorName, amountCents, today, fullWidth = false }: {
  planId: string; investorName: string; amountCents: number; today: string; fullWidth?: boolean;
}) {
  const text = useMessages().adminSavings;
  return (
    <Popup title={text.recordTitle(investorName)} description={text.recordDescription} trigger={text.record}
      triggerClassName={buttonStyles({ size: fullWidth ? "md" : "sm", variant: "approve", className: fullWidth ? "w-full" : "whitespace-nowrap" })}>
      {(close) => <RecordForm planId={planId} amountCents={amountCents} today={today} onBooked={close} />}
    </Popup>
  );
}

function RecordForm({ planId, amountCents, today, onBooked }: { planId: string; amountCents: number; today: string; onBooked: () => void }) {
  const text = useMessages().adminSavings;
  const format = useFormatter();
  const [state, formAction] = useActionState(bookSavingsPaymentAction.bind(null, planId), idleActionState);
  useEffect(() => {
    if (state.status === "success") onBooked();
  }, [state, onBooked]);
  const errors = fieldErrorsOf(state);
  const values = submittedValuesOf(state);
  const fee = savingsFeeCents(amountCents);
  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <ActionStateAlert state={state} />
      <p className="rounded-lg bg-well px-3.5 py-2.5 text-sm text-fg">
        {text.recordSummary(format.currency(amountCents), format.currency(amountCents - fee))}
      </p>
      <label className={labelStyles}>
        {text.receivedOn}
        <input type="date" name="receivedOn" defaultValue={values.receivedOn ?? today} max={today} required className={inputStyles} />
      </label>
      {errors.receivedOn ? <p role="alert" className="-mt-2 text-sm text-loss">{errors.receivedOn}</p> : null}
      <SubmitButton variant="approve" pendingLabel={text.recording}>{text.recordSave}</SubmitButton>
    </form>
  );
}
