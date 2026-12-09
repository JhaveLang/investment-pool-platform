"use client";

import { useActionState, useEffect } from "react";
import { createSavingsPlanAction, deleteSavingsPlanAction } from "@/actions/savings-plans";
import { ActionStateAlert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { ConfirmDialog, useConfirmation } from "@/components/ui/confirm-dialog";
import { FormField, labelStyles } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { Popup } from "@/components/ui/popup";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { DetailRow } from "@/components/transactions/deposit-account-box";
import { useFormatter, useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import type { DepositAccount } from "@/lib/deposit-accounts";
import { depositFeeCents } from "@/lib/fees";
import { formatIban } from "@/lib/iban";
import { SAVINGS_DAYS } from "@/lib/savings-plans";

type Plan = { id: string; amountCents: number; dayOfMonth: number; reference: string; startsOn: string };

/** The investor's "Sparplan" tab: set up a plan, or see the standing-order details of the active one and delete it. */
export function SavingsPlanPanel({ plan, account, payments, lastReceivedOn }: {
  plan: Plan | null; account: DepositAccount | null; payments: number; lastReceivedOn: string | null;
}) {
  const text = useMessages().savings;
  if (!plan || !account) {
    return (
      <div className="flex flex-col items-start gap-4">
        <div>
          <p className="font-display text-lg font-semibold text-fg">{text.emptyTitle}</p>
          <p className="mt-1 max-w-prose text-sm text-muted">{text.emptyBody}</p>
        </div>
        <Popup title={text.setUp} description={text.setUpDescription} trigger={<><Icon name="plusCircle" className="size-4" />{text.setUp}</>}
          triggerClassName={buttonStyles({ size: "md" })}>
          {(close) => <SetUpForm onSaved={close} />}
        </Popup>
      </div>
    );
  }
  return <ActivePlan plan={plan} account={account} payments={payments} lastReceivedOn={lastReceivedOn} />;
}

function SetUpForm({ onSaved }: { onSaved: () => void }) {
  const text = useMessages().savings;
  const [state, formAction] = useActionState(createSavingsPlanAction, idleActionState);
  useEffect(() => {
    if (state.status === "success") onSaved();
  }, [state, onSaved]);
  const errors = fieldErrorsOf(state);
  const values = submittedValuesOf(state);
  return (
    // React resets a form after each submit; keyed by what was sent, a refused attempt redraws it with those values.
    <form key={JSON.stringify(values)} action={formAction} noValidate className="flex flex-col gap-4">
      <ActionStateAlert state={state} />
      <FormField name="amount" id="savings-amount" label={text.amount} hint={text.amountHint} inputMode="decimal" required
        autoComplete="off" defaultValue={values.amount ?? ""} error={errors.amount} />
      <div>
        <label htmlFor="savings-day" className={labelStyles}>{text.day}</label>
        <Select id="savings-day" name="dayOfMonth" defaultValue={values.dayOfMonth || "1"}>
          {SAVINGS_DAYS.map((day) => <option key={day} value={day}>{text.dayOption(day)}</option>)}
        </Select>
        <p className="mt-1 text-xs text-subtle">{text.dayHint}</p>
        {errors.dayOfMonth ? <p role="alert" className="mt-1 text-sm text-loss">{errors.dayOfMonth}</p> : null}
      </div>
      <SubmitButton pendingLabel={text.saving}>{text.setUp}</SubmitButton>
    </form>
  );
}

function ActivePlan({ plan, account, payments, lastReceivedOn }: { plan: Plan; account: DepositAccount; payments: number; lastReceivedOn: string | null }) {
  const { savings: text, receiving } = useMessages();
  const format = useFormatter();
  const fee = depositFeeCents(plan.amountCents, "bank_transfer");
  const [state, formAction] = useActionState(deleteSavingsPlanAction.bind(null, plan.id), idleActionState);
  const { formRef, dialogRef, onSubmit, confirm } = useConfirmation(true);
  return (
    <div className="flex flex-col gap-4">
      <ActionStateAlert state={state} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="label-caps text-muted">{text.active}</p>
          <p className="font-display text-xl font-semibold text-fg">{text.monthly(format.currency(plan.amountCents), plan.dayOfMonth)}</p>
          <p className="mt-0.5 text-sm text-muted">
            {payments > 0 && lastReceivedOn ? text.payments(payments, format.calendarDate(lastReceivedOn)) : text.noPayments}
          </p>
        </div>
        <form ref={formRef} action={formAction} onSubmit={onSubmit}>
          <SubmitButton size="sm" variant="danger" pendingLabel={text.deleting}>{text.delete}</SubmitButton>
          <ConfirmDialog dialogRef={dialogRef} title={text.deleteTitle} confirmLabel={text.delete} cancelLabel={text.cancel} onConfirm={confirm}>
            {text.deleteBody}
          </ConfirmDialog>
        </form>
      </div>
      <section aria-label={text.standingOrderTitle} className="rounded-lg bg-well p-4">
        <p className="font-display text-[15px] font-semibold text-fg">{text.standingOrderTitle}</p>
        <p className="mt-1 text-sm text-muted">{text.standingOrderHint}</p>
        <dl className="mt-2 divide-y divide-line">
          <DetailRow label={receiving.recipient} value={account.accountHolder} copy={account.accountHolder} />
          {account.iban
            ? <DetailRow label={receiving.iban} value={formatIban(account.iban)} copy={account.iban} mono />
            : <DetailRow label={receiving.accountNumberLabel} value={account.accountNumber} copy={account.accountNumber} mono />}
          {account.bic ? <DetailRow label="BIC / SWIFT" value={account.bic} copy={account.bic} mono /> : null}
          <DetailRow label={text.amountLabel} value={format.currency(plan.amountCents)} copy={(plan.amountCents / 100).toFixed(2).replace(".", ",")} />
          <DetailRow label={text.interval} value={text.intervalValue(plan.dayOfMonth)} />
          <DetailRow label={text.firstExecution} value={format.calendarDate(plan.startsOn)} />
          <DetailRow label={receiving.reference} value={plan.reference} copy={plan.reference} mono />
        </dl>
        <p className="mt-2 text-xs text-subtle">{text.feeNote(format.currency(fee), format.currency(plan.amountCents - fee))}</p>
      </section>
    </div>
  );
}
