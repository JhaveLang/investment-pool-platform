"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { withSuccessToast } from "@/components/ui/action-state-alert";
import { Popup } from "@/components/ui/popup";
import { Icon } from "@/components/ui/icon";
import { addPaymentMethodAction, completePaymentMethodAction, removePaymentMethodAction } from "@/actions/payment-methods";
import { CoinField } from "@/components/transactions/coin-field";
import { ActionStateAlert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { FormField, labelStyles } from "@/components/ui/form-field";
import { PasswordField } from "@/components/ui/password-field";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/fees";
import { paymentLabel } from "@/lib/payment-rails";

/** Adds a SEPA account or a wallet / exchange address; the type is disabled once its limit is reached. */
export function AddPaymentMethodForm({ sepaFull, walletFull, onSaved }: { sepaFull: boolean; walletFull: boolean; onSaved?: () => void }) {
  const messages = useMessages();
  const text = messages.savedMethods;
  const destination = messages.withdrawals;
  const [state, formAction] = useActionState(addPaymentMethodAction, idleActionState);
  useEffect(() => {
    if (state.status === "success") onSaved?.();
  }, [state, onSaved]);
  const fieldErrors = fieldErrorsOf(state);
  const values = submittedValuesOf(state);
  const isFull = (method: PaymentMethod) => (method === "bank_transfer" ? sepaFull : walletFull);
  const firstOpen = PAYMENT_METHODS.find(method => !isFull(method)) ?? "bank_transfer";
  const [method, setMethod] = useState<PaymentMethod>(() => {
    const submitted = PAYMENT_METHODS.find(option => option === values.method);
    return submitted && !isFull(submitted) ? submitted : firstOpen;
  });
  const bank = method === "bank_transfer";
  const [bankFormat, setBankFormat] = useState<"iban" | "account">(values.accountNumber ? "account" : "iban");

  if (sepaFull && walletFull) {
    return <p className="text-sm text-muted">{text.sepaFull} {text.walletFull}</p>;
  }
  return (
    // Keyed on success so the entered account and the password are cleared once it is saved.
    <form key={state.status === "success" ? `saved-${state.message}` : "editing"} action={formAction} noValidate className="space-y-4">
      <ActionStateAlert state={state} />
      <div>
        <label htmlFor="payment-method-type" className={labelStyles}>{text.type}</label>
        <Select id="payment-method-type" name="method" value={method} onChange={event => setMethod(event.target.value as PaymentMethod)}>
          {PAYMENT_METHODS.map(option => (
            <option key={option} value={option} disabled={isFull(option)}>{paymentLabel(messages.paymentMethods, option)}</option>
          ))}
        </Select>
        {sepaFull ? <p className="mt-1 text-xs text-subtle">{text.sepaFull}</p> : null}
        {walletFull ? <p className="mt-1 text-xs text-subtle">{text.walletFull}</p> : null}
      </div>
      <FormField key="holder" name="accountHolder" label={bank ? destination.accountHolder : destination.walletHolder} maxLength={120}
        autoComplete="name" required hint={text.fullNameHint} defaultValue={values.accountHolder} error={fieldErrors.accountHolder} />
      {bank ? (
        <>
          <div>
            <label htmlFor="payment-bank-format" className={labelStyles}>{text.bankFormat}</label>
            <Select id="payment-bank-format" value={bankFormat} onChange={event => setBankFormat(event.target.value as "iban" | "account")}>
              <option value="iban">{text.formatIban}</option>
              <option value="account">{text.formatAccount}</option>
            </Select>
            <p className="mt-1 text-xs text-subtle">{text.cardHint}</p>
          </div>
          {bankFormat === "iban" ? (
            <FormField key="iban" name="iban" label={destination.iban} autoComplete="off" spellCheck={false} required
              placeholder={destination.ibanPlaceholder} defaultValue={values.iban} error={fieldErrors.iban} />
          ) : (
            <>
              <FormField key="account-number" name="accountNumber" label={text.accountNumber} autoComplete="off" spellCheck={false} required
                maxLength={40} defaultValue={values.accountNumber} error={fieldErrors.accountNumber} />
              <FormField key="bic" name="bic" label={text.bic} autoComplete="off" spellCheck={false} required maxLength={11}
                defaultValue={values.bic} error={fieldErrors.bic} />
              <FormField key="bank-name" name="bankName" label={text.bankName} autoComplete="off" required maxLength={120}
                defaultValue={values.bankName} error={fieldErrors.bankName} />
            </>
          )}
          <FormField key="holder-street" name="holderStreet" label={text.holderStreet} autoComplete="address-line1" required maxLength={120}
            hint={text.addressHint} defaultValue={values.holderStreet} error={fieldErrors.holderStreet} />
          <FormField key="holder-city" name="holderCity" label={text.holderCity} autoComplete="off" required maxLength={120}
            placeholder="10115 Berlin" defaultValue={values.holderCity} error={fieldErrors.holderCity} />
        </>
      ) : (
        <>
          <CoinField key={`coin-${method}`} value={values.asset} error={fieldErrors.asset} />
          <FormField key={`address-${method}`} name="walletAddress" autoComplete="off" spellCheck={false} required
            label={method === "exchange" ? destination.exchangeAddress : destination.walletAddress}
            hint={destination.walletNetworkHint} defaultValue={values.walletAddress} error={fieldErrors.walletAddress} />
          <FormField key={`memo-${method}`} name="memo" label={text.memo} hint={text.memoHint} autoComplete="off" spellCheck={false}
            maxLength={64} defaultValue={values.memo} error={fieldErrors.memo} />
        </>
      )}
      <PasswordField name="currentPassword" label={text.currentPassword} autoComplete="current-password" required
        error={fieldErrors.currentPassword} />
      <SubmitButton pendingLabel={text.saving}>{text.save}</SubmitButton>
    </form>
  );
}

/** "Remove" opens a password confirmation for this one saved method. */
export function RemovePaymentMethodForm({ id, label }: { id: string; label: string }) {
  const text = useMessages().savedMethods;
  const [open, setOpen] = useState(false);
  // The confirmation toasts as soon as the server answers: this form is gone once the method is removed.
  const removeAction = useMemo(() => withSuccessToast(removePaymentMethodAction.bind(null, id)), [id]);
  const [state, formAction] = useActionState(removeAction, idleActionState);
  const fieldErrors = fieldErrorsOf(state);

  if (!open) {
    return (
      <button type="button" className={buttonStyles({ variant: "secondary", size: "sm" })} onClick={() => setOpen(true)}
        aria-label={`${text.remove}: ${label}`}>
        {text.remove}
      </button>
    );
  }
  return (
    <form action={formAction} noValidate className="mt-3 w-full space-y-3 rounded-lg bg-well p-3">
      <p className="text-sm font-semibold">{text.removeTitle}</p>
      <p className="text-sm text-muted">{text.removeHint}</p>
      <ActionStateAlert state={state} />
      <PasswordField name="currentPassword" label={text.currentPassword} autoComplete="current-password" required
        error={fieldErrors.currentPassword} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton size="sm" pendingLabel={text.removing}>{text.remove}</SubmitButton>
        <button type="button" className={buttonStyles({ variant: "secondary", size: "sm" })} onClick={() => setOpen(false)}>
          {text.cancel}
        </button>
      </div>
    </form>
  );
}

/** What a saved method still lacks: the holder's name, and for a bank account the holder's address. */
export type MissingDetails = { holder: boolean; address: boolean };

/** The fields for whatever is missing; shared by the profile form and the window on the payout page. */
export function MissingDetailsFields({ id, missing, values, errors, autoFocus = false }: {
  id: string; missing: MissingDetails; values: Partial<Record<string, string>>; errors: Partial<Record<string, string>>; autoFocus?: boolean;
}) {
  const text = useMessages().savedMethods;
  return <>
    {missing.holder ? (
      <FormField name="accountHolder" id={`field-accountHolder-${id}`} label={text.holderLabel} hint={text.fullNameHint}
        maxLength={120} autoComplete="name" required autoFocus={autoFocus} defaultValue={values.accountHolder} error={errors.accountHolder} />
    ) : null}
    {missing.address ? <>
      <FormField name="holderStreet" id={`field-holderStreet-${id}`} label={text.holderStreet} hint={text.addressHint} maxLength={120}
        autoComplete="address-line1" required autoFocus={autoFocus && !missing.holder} defaultValue={values.holderStreet} error={errors.holderStreet} />
      <FormField name="holderCity" id={`field-holderCity-${id}`} label={text.holderCity} placeholder="10115 Berlin" maxLength={120}
        autoComplete="off" required defaultValue={values.holderCity} error={errors.holderCity} />
    </> : null}
  </>;
}

/** For a saved method without the holder's name or (bank) address: a note and the fields, saved in place (no remove and re-add). */
export function CompleteMethodForm({ id, missing }: { id: string; missing: MissingDetails }) {
  const text = useMessages().savedMethods;
  const action = useMemo(() => withSuccessToast(completePaymentMethodAction.bind(null, id)), [id]);
  const [state, formAction] = useActionState(action, idleActionState);
  return (
    <form action={formAction} noValidate className="w-full space-y-3 rounded-lg bg-well p-3">
      <p className="text-sm font-semibold text-fg">{missing.holder ? text.holderMissing : text.addressMissing}</p>
      <ActionStateAlert state={state} />
      <MissingDetailsFields id={id} missing={missing} values={submittedValuesOf(state)} errors={fieldErrorsOf(state)} />
      <SubmitButton size="sm" pendingLabel={text.holderSaving}>{missing.address ? text.detailsSave : text.holderSave}</SubmitButton>
    </form>
  );
}

/** "Add payout method" opens the form in a modal, which closes once the method is saved (the list shows it). */
export function AddPaymentMethodButton({ sepaFull, walletFull }: { sepaFull: boolean; walletFull: boolean }) {
  const messages = useMessages();
  const text = messages.savedMethods;
  return (
    <Popup title={text.add} description={text.securityNote} triggerLabel={text.add} triggerTitle={text.add}
      trigger={<><Icon name="plusCircle" className="size-4" /><span className="max-sm:sr-only">{messages.common.add}</span></>} triggerClassName={buttonStyles({ size: "sm" })}>
      {(close) => <AddPaymentMethodForm sepaFull={sepaFull} walletFull={walletFull} onSaved={close} />}
    </Popup>
  );
}
