"use client";

import { useActionState, useState } from "react";
import { bookFixPoolMaturityAction } from "@/actions/investor-options";
import { ActionStateAlert } from "@/components/ui/alert";
import { ConfirmDialog, useConfirmation } from "@/components/ui/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormatter, useLocale, useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf, type ActionState } from "@/lib/action-state";
import { todayIsoDate } from "@/lib/calendar";
import { parseAmountToCents } from "@/lib/money";

/** "Ablauf Fix-Pool buchen": maturity date, amount and an optional note, booked after a confirmation. */
export function FixPoolMaturityForm({ userId }: { userId: string }) {
  const [state, formAction] = useActionState(bookFixPoolMaturityAction.bind(null, userId), idleActionState);
  // A booked maturity remounts the fields empty, so the same payout isn't booked twice by accident.
  const resetKey = state.status === "success" ? state.data?.bookedAt : "form";
  return (
    <div className="space-y-4">
      <ActionStateAlert state={state} />
      <MaturityFields key={resetKey} formAction={formAction} state={state} />
    </div>
  );
}

function MaturityFields({ formAction, state }: { formAction: (form: FormData) => void; state: ActionState }) {
  const text = useMessages().investorOptions.fixPool;
  const locale = useLocale();
  const format = useFormatter();
  const fieldErrors = fieldErrorsOf(state);
  const values = state.status === "error" ? submittedValuesOf(state) : {};
  const today = todayIsoDate();
  const [amount, setAmount] = useState(values.amount ?? "");
  const [maturedOn, setMaturedOn] = useState(values.maturedOn ?? today);
  const [note, setNote] = useState(values.note ?? "");
  const { formRef, dialogRef, onSubmit, confirm } = useConfirmation(true);

  const cents = parseAmountToCents(amount, locale);
  const shownAmount = cents && cents > 0 ? format.currency(cents) : `${amount} €`;
  const shownDate = /^\d{4}-\d{2}-\d{2}$/.test(maturedOn) ? format.calendarDate(maturedOn) : maturedOn;

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          name="maturedOn"
          type="date"
          label={text.date}
          max={today}
          required
          value={maturedOn}
          onChange={(event) => setMaturedOn(event.target.value)}
          error={fieldErrors.maturedOn}
        />
        <FormField
          name="amount"
          label={text.amount}
          inputMode="decimal"
          autoComplete="off"
          required
          placeholder="500,00"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          hint={text.amountHint}
          error={fieldErrors.amount}
        />
      </div>
      <FormField
        name="note"
        label={text.note}
        maxLength={300}
        autoComplete="off"
        placeholder={text.notePlaceholder}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        error={fieldErrors.note}
      />
      <div className="flex justify-end">
        <SubmitButton pendingLabel={text.submitPending}>
          <Icon name="percent" className="size-4" />
          {text.submit}
        </SubmitButton>
      </div>
      <ConfirmDialog
        dialogRef={dialogRef}
        title={text.confirmTitle}
        confirmLabel={text.submit}
        cancelLabel={text.cancel}
        confirmVariant="primary"
        onConfirm={confirm}
      >
        {text.confirmBody(shownAmount, shownDate)}
      </ConfirmDialog>
    </form>
  );
}
