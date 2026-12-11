"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { withSuccessToast } from "@/components/ui/action-state-alert";
import { confirmSavingsOrderAction, createSavingsPlanAction, deleteSavingsPlanAction } from "@/actions/savings-plans";
import { ActionStateAlert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { ConfirmDialog, useConfirmation } from "@/components/ui/confirm-dialog";
import { FormField, labelStyles } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { Popup } from "@/components/ui/popup";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SuccessDialog } from "@/components/ui/success-dialog";
import { AccountLogo } from "@/components/transactions/account-logo";
import { DetailRow } from "@/components/transactions/deposit-account-box";
import { useFormatter, useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import type { DepositAccount } from "@/lib/deposit-accounts";
import { formatIban } from "@/lib/iban";
import { SAVINGS_DAYS } from "@/lib/savings-plans";

type Plan = { id: string; amountCents: number; dayOfMonth: number; reference: string; startsOn: string; orderConfirmedAt: string | null };

/**
 * The investor's "Sparplan" tab. Works like a deposit: after setting up, a window with the standing-order details
 * opens by itself; "Ich habe den Dauerauftrag eingerichtet" confirms it and shows the success window.
 */
export function SavingsPlanPanel({ plan, account, payments, lastReceivedOn }: {
  plan: Plan | null; account: DepositAccount | null; payments: number; lastReceivedOn: string | null;
}) {
  const text = useMessages().savings;
  // A plan that wasn't there when the page loaded was just set up here: its standing-order window opens by itself. (The
  // page refreshes with the new plan in the same moment the form reports success, so the form can't announce it.)
  const [planIdAtStart] = useState(plan?.id ?? null);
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
  return <ActivePlan plan={plan} account={account} payments={payments} lastReceivedOn={lastReceivedOn}
    openWindow={plan.id !== planIdAtStart && !plan.orderConfirmedAt} />;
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

function ActivePlan({ plan, account, payments, lastReceivedOn, openWindow }: {
  plan: Plan; account: DepositAccount; payments: number; lastReceivedOn: string | null; openWindow: boolean;
}) {
  const text = useMessages().savings;
  const format = useFormatter();
  // The confirmation toasts as soon as the server answers: this card is gone once the plan is deleted.
  const deleteAction = useMemo(() => withSuccessToast(deleteSavingsPlanAction.bind(null, plan.id)), [plan.id]);
  const [state, formAction] = useActionState(deleteAction, idleActionState);
  const { formRef, dialogRef, onSubmit, confirm } = useConfirmation(true);
  const [showSuccess, setShowSuccess] = useState(false);
  const confirmed = Boolean(plan.orderConfirmedAt);
  return (
    <div className="flex flex-col gap-4">
      <ActionStateAlert state={state} />
      <div>
        <div>
          <p className="label-caps text-muted">{text.active}</p>
          <p className="font-display text-xl font-semibold text-fg">{text.monthly(format.currency(plan.amountCents), plan.dayOfMonth)}</p>
          <p className="mt-0.5 text-sm text-muted">
            {payments > 0 && lastReceivedOn ? text.payments(payments, format.calendarDate(lastReceivedOn)) : text.firstPayment(format.calendarDate(plan.startsOn))}
          </p>
          <p className="mt-2">
            {confirmed && plan.orderConfirmedAt
              ? <Badge tone="success">{text.orderConfirmedOn(format.calendarDate(plan.orderConfirmedAt.slice(0, 10)))}</Badge>
              : <Badge tone="warning">{text.orderOpen}</Badge>}
          </p>
        </div>
      </div>
      {/* The main action first; deleting comes after it (side by side from tablet width). */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <Popup size="form" initiallyOpen={openWindow} title={text.windowTitle} description={text.windowDescription}
        trigger={<><Icon name="bank" className="size-4" />{text.showDetails}</>} triggerClassName={buttonStyles({ size: "md", className: "w-full sm:w-auto" })}>
        {(close) => (
          <>
            <CloseWhenConfirmed confirmed={confirmed} onConfirmed={() => { close(); setShowSuccess(true); }} />
            <StandingOrderDetails plan={plan} account={account} />
            {confirmed ? null : <ConfirmOrderButton planId={plan.id} onConfirmed={() => { close(); setShowSuccess(true); }} />}
          </>
        )}
      </Popup>
        <form ref={formRef} action={formAction} onSubmit={onSubmit} className="self-start sm:self-auto">
          <SubmitButton size="sm" variant="danger" pendingLabel={text.deleting}>{text.delete}</SubmitButton>
          <ConfirmDialog dialogRef={dialogRef} title={text.deleteTitle} confirmLabel={text.delete} cancelLabel={text.cancel} onConfirm={confirm}>
            {text.deleteBody}
          </ConfirmDialog>
        </form>
      </div>
      <SuccessDialog open={showSuccess} title={text.successTitle} closeLabel={text.successDone} onClose={() => setShowSuccess(false)}>
        {text.successBody(format.currency(plan.amountCents), format.calendarDate(plan.startsOn))}
      </SuccessDialog>
    </div>
  );
}

/** Bank details on the left, how to set up the standing order on the right (stacked on phones). */
function StandingOrderDetails({ plan, account }: { plan: Plan; account: DepositAccount }) {
  const { savings: text, receiving } = useMessages();
  const format = useFormatter();
  return (
    <section aria-label={text.standingOrderTitle} className="@container rounded-lg bg-well p-4">
      <p className="flex items-center gap-2 font-display text-[15px] font-semibold text-fg">
        <AccountLogo account={account} className="size-6" />
        {text.standingOrderTitle}
      </p>
      <p className="mt-1 text-sm text-muted">{receiving.toAccount(account.label)}</p>
      <div className="grid gap-x-6 @2xl:grid-cols-[minmax(0,1fr)_16rem]">
        <dl className="mt-2 min-w-0 divide-y divide-line">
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
        <div className="mt-3 border-t border-line pt-3 @2xl:mt-2 @2xl:border-t-0 @2xl:border-l @2xl:pt-0 @2xl:pl-6">
          <p className="text-sm font-semibold text-fg">{text.stepsTitle}</p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-muted">
            {text.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          {account.iban && !account.iban.toUpperCase().startsWith("DE") ? (
            <p className="mt-3 text-xs leading-relaxed text-muted">{text.foreignIban(account.iban.slice(0, 2).toUpperCase())}</p>
          ) : null}
          <p className="mt-3 text-xs text-subtle">{text.creditNote(format.currency(plan.amountCents))}</p>
        </div>
      </div>
    </section>
  );
}

/** "Ich habe den Dauerauftrag eingerichtet": saves the confirmation; the caller closes the window and shows success. */
function ConfirmOrderButton({ planId, onConfirmed }: { planId: string; onConfirmed: () => void }) {
  const text = useMessages().savings;
  const [state, action] = useActionState(confirmSavingsOrderAction.bind(null, planId), idleActionState);
  useEffect(() => {
    if (state.status === "success") onConfirmed();
  }, [state, onConfirmed]);
  return (
    <form action={action} className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
      <p className="text-xs text-muted">{text.confirmHint}</p>
      <SubmitButton variant="approve" className="h-12 w-full text-base" pendingLabel={text.confirming}>
        <Icon name="shieldCheck" className="size-5" />
        {text.confirmOrder}
      </SubmitButton>
      {state.status === "error" ? <p role="alert" className="text-sm text-loss">{state.message}</p> : null}
    </form>
  );
}

/**
 * The page refreshes as soon as the confirmation is saved, which can replace the button before it reports back; so the
 * window also closes when the plan turns confirmed while it is open (not when it was confirmed already).
 */
function CloseWhenConfirmed({ confirmed, onConfirmed }: { confirmed: boolean; onConfirmed: () => void }) {
  const confirmedAtStart = useRef(confirmed);
  useEffect(() => {
    if (confirmed && !confirmedAtStart.current) onConfirmed();
  }, [confirmed, onConfirmed]);
  return null;
}
