"use client";

import { useActionState } from "react";
import { saveReceivingAccountsAction } from "@/actions/receiving-accounts";
import { ActionStateAlert } from "@/components/ui/alert";
import { FormField } from "@/components/ui/form-field";
import { PasswordField } from "@/components/ui/password-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import { formatIban } from "@/lib/iban";
import { coinLabel, DEPOSIT_COINS } from "@/lib/payment-rails";
import type { ReceivingAccounts } from "@/lib/receiving-accounts";

const fieldId = (name: string) => `receiving-${name.replace(/[^A-Za-z0-9]+/g, "-")}`;

/** Admin, Pool page: the pool's bank account and one address per deposit coin, saved together with the admin password. */
export function ReceivingAccountsForm({ accounts }: { accounts: ReceivingAccounts }) {
  const text = useMessages().receiving;
  const [state, formAction] = useActionState(saveReceivingAccountsAction, idleActionState);
  const errors = fieldErrorsOf(state);
  const values = submittedValuesOf(state);
  const bank = accounts.bank;
  const value = (name: string, stored: string | null | undefined) => values[name] ?? stored ?? "";

  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
      <ActionStateAlert state={state} />
      <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-display text-[15px] font-semibold text-fg">{text.bankTitle}</legend>
        <FormField name="bankHolder" id={fieldId("bankHolder")} label={text.accountHolder} maxLength={120} autoComplete="off"
          defaultValue={value("bankHolder", bank?.accountHolder)} error={errors.bankHolder} />
        <FormField name="bankIban" id={fieldId("bankIban")} label={text.iban} autoComplete="off" spellCheck={false}
          defaultValue={value("bankIban", bank?.iban ? formatIban(bank.iban) : null)} error={errors.bankIban} />
        <FormField name="bankBic" id={fieldId("bankBic")} label={text.bic} maxLength={11} autoComplete="off" spellCheck={false}
          defaultValue={value("bankBic", bank?.bic)} error={errors.bankBic} />
        <FormField name="bankName" id={fieldId("bankName")} label={text.bankName} maxLength={120} autoComplete="off"
          defaultValue={value("bankName", bank?.bankName)} error={errors.bankName} />
      </fieldset>

      <fieldset className="min-w-0 space-y-4">
        <legend className="mb-1 font-display text-[15px] font-semibold text-fg">{text.walletsTitle}</legend>
        <p className="text-sm text-muted">{text.walletsHint}</p>
        {DEPOSIT_COINS.map((coin) => {
          const stored = accounts[coin];
          return (
            <div key={coin} className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <FormField name={`wallet:${coin}`} id={fieldId(`wallet-${coin}`)} label={text.address(coinLabel(coin))} autoComplete="off"
                spellCheck={false} maxLength={128} defaultValue={value(`wallet:${coin}`, stored?.walletAddress)} error={errors[`wallet:${coin}`]} />
              <FormField name={`memo:${coin}`} id={fieldId(`memo-${coin}`)} label={text.memo} autoComplete="off" spellCheck={false}
                maxLength={64} defaultValue={value(`memo:${coin}`, stored?.memo)} error={errors[`memo:${coin}`]} />
            </div>
          );
        })}
      </fieldset>

      <div className="max-w-sm space-y-3 border-t border-line pt-4">
        <PasswordField name="currentPassword" label={text.passwordLabel} autoComplete="current-password" required error={errors.currentPassword} />
        <p className="text-xs text-subtle">{text.securityNote}</p>
        <SubmitButton pendingLabel={text.saving}>{text.save}</SubmitButton>
      </div>
    </form>
  );
}
