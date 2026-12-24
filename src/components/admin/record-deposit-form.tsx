"use client";

import { useActionState, useState } from "react";
import { ActionStateAlert } from "@/components/ui/alert";
import { FormField, labelStyles, TextAreaField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, type ActionState } from "@/lib/action-state";
import { DEPOSIT_COINS, coinLabel } from "@/lib/payment-rails";

/** A pool account the money may have arrived on; the form offers those for the chosen method and coin. */
export type RecordDepositAccount = { id: string; kind: "bank" | "wallet"; label: string; asset: string | null };

type RecordDepositFormProps = {
  /** Server Action with the investor id already bound. */
  action: (previousState: ActionState, formData: FormData) => Promise<ActionState>;
  accounts: RecordDepositAccount[];
  /** Earliest and latest day received: the investor's registration and today. */
  minDate: string;
  today: string;
  /** A fresh key per page render, so a double submit books once. */
  idempotencyKey: string;
};

/**
 * The admin records a deposit that arrived without a request from the investor (owner's request, 23.12.2026). It is
 * credited at once, with the payment method's fee, and the investor is notified as for any confirmed deposit.
 */
export function RecordDepositForm({ action, accounts, minDate, today, idempotencyKey }: RecordDepositFormProps) {
  const messages = useMessages();
  const text = messages.admin.recordDeposit;
  const [state, formAction] = useActionState(action, idleActionState);
  const fieldErrors = fieldErrorsOf(state);
  const [method, setMethod] = useState<"crypto" | "bank_transfer" | "exchange">("crypto");
  const [asset, setAsset] = useState<string>(DEPOSIT_COINS[0]);
  const offered = accounts.filter((account) => (method === "bank_transfer" ? account.kind === "bank" : account.kind === "wallet" && account.asset === asset));

  return (
    // The page renders a new key after each booking: the form starts empty and the next booking can't repeat this one.
    <form key={idempotencyKey} action={formAction} noValidate className="space-y-5">
      <ActionStateAlert state={state} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField name="amount" label={text.amount} hint={text.amountHint} inputMode="decimal" required error={fieldErrors.amount} />
        <FormField name="receivedOn" label={text.receivedOn} type="date" min={minDate} max={today} defaultValue={today} required error={fieldErrors.receivedOn} />
        <div>
          <label htmlFor="record-deposit-method" className={labelStyles}>{text.method}</label>
          <Select id="record-deposit-method" name="method" value={method} onChange={(event) => setMethod(event.target.value as typeof method)}>
            <option value="crypto">{messages.paymentMethods.crypto}</option>
            <option value="bank_transfer">{messages.paymentMethods.bank_transfer}</option>
            <option value="exchange">{messages.paymentMethods.exchange}</option>
          </Select>
        </div>
        {method === "bank_transfer" ? null : (
          <div>
            <label htmlFor="record-deposit-asset" className={labelStyles}>{text.coin}</label>
            <Select id="record-deposit-asset" name="asset" value={asset} onChange={(event) => setAsset(event.target.value)}>
              {DEPOSIT_COINS.map((coin) => <option key={coin} value={coin}>{coinLabel(coin)}</option>)}
            </Select>
            {fieldErrors.asset ? <p className="mt-1 text-sm text-loss">{fieldErrors.asset}</p> : null}
          </div>
        )}
        <div className="sm:col-span-2">
          <label htmlFor="record-deposit-account" className={labelStyles}>{text.depositAccount}</label>
          <Select id="record-deposit-account" name="depositAccountId" defaultValue="" key={`${method}-${asset}`}>
            <option value="">{text.depositAccountAuto}</option>
            {offered.map((account) => <option key={account.id} value={account.id}>{account.label}</option>)}
          </Select>
        </div>
      </div>
      <TextAreaField name="note" label={text.note} rows={2} maxLength={500} error={fieldErrors.note} />
      <p className="text-sm text-muted">{text.consequence}</p>
      <div className="flex justify-end">
        <SubmitButton pendingLabel={text.pending}>{text.save}</SubmitButton>
      </div>
    </form>
  );
}
