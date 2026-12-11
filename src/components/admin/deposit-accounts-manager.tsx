"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { withSuccessToast } from "@/components/ui/action-state-alert";
import { deleteDepositAccountAction, saveDepositAccountAction, setDepositAccountActiveAction } from "@/actions/deposit-accounts";
import { ActionStateAlert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { ConfirmDialog, useConfirmation } from "@/components/ui/confirm-dialog";
import { FormField, labelStyles } from "@/components/ui/form-field";
import { PasswordField } from "@/components/ui/password-field";
import { Popup } from "@/components/ui/popup";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { useLocale, useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import { amountRangeLabel, LOGO_TYPES, type DepositAccount } from "@/lib/deposit-accounts";
import { AccountLogo } from "@/components/transactions/account-logo";
import { formatIban } from "@/lib/iban";
import { coinLabel, DEPOSIT_COINS } from "@/lib/payment-rails";

/** Full details as investors will see them: holder, IBAN or account number, BIC and bank; or coin, address and memo. */
export function depositAccountDetails(account: DepositAccount): string {
  return account.kind === "bank"
    ? [account.accountHolder, account.iban ? formatIban(account.iban) : `Konto ${account.accountNumber}`, account.bic ? `BIC ${account.bic}` : null, account.bankName]
      .filter(Boolean).join(" · ")
    : [account.asset ? coinLabel(account.asset) : null, account.walletAddress, account.memo ? `Memo ${account.memo}` : null].filter(Boolean).join(" · ");
}

/** Add or edit one account; `account` given means edit. Saving needs the admin's password. */
function DepositAccountForm({ account, onSaved }: { account?: DepositAccount; onSaved?: () => void }) {
  const messages = useMessages();
  const text = messages.receiving;
  const [state, formAction] = useActionState(saveDepositAccountAction.bind(null, account?.id ?? null), idleActionState);
  useEffect(() => {
    if (state.status === "success") onSaved?.();
  }, [state, onSaved]);
  const errors = fieldErrorsOf(state);
  const values = submittedValuesOf(state);
  const value = (name: keyof DepositAccount) => values[name] ?? (account?.[name] as string | null | undefined) ?? "";
  const [kind, setKind] = useState<"bank" | "wallet">((values.kind as "bank" | "wallet") || account?.kind || "bank");
  const [bankFormat, setBankFormat] = useState<"iban" | "account">(values.accountNumber || account?.accountNumber ? "account" : "iban");
  const id = account?.id ?? "new";
  const locale = useLocale();
  // A stored range as the admin types it: 75000 → "750,00" (German) or "750.00".
  const amountInput = (cents: number | null | undefined) => {
    if (cents === null || cents === undefined) return "";
    const text = (cents / 100).toFixed(2);
    return locale === "de" ? text.replace(".", ",") : text;
  };

  return (
    // Keyed on success so a new account's form is cleared once it is saved.
    <form key={state.status === "success" && !account ? `saved-${state.message}` : "editing"} action={formAction} noValidate className="flex flex-col gap-4">
      <ActionStateAlert state={state} />
      {/* Two columns from tablet width: related fields side by side, long ones across both. */}
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor={`deposit-kind-${id}`} className={labelStyles}>{text.kind}</label>
        <Select id={`deposit-kind-${id}`} name="kind" value={kind} onChange={(event) => setKind(event.target.value as "bank" | "wallet")}>
          <option value="bank">{text.kindBank}</option>
          <option value="wallet">{text.kindWallet}</option>
        </Select>
      </div>
      <FormField name="label" id={`deposit-label-${id}`} label={text.label} hint={text.labelHint} maxLength={80} required defaultValue={value("label")} error={errors.label} />
      {kind === "bank" ? (
        <>
          <div>
            <label htmlFor={`deposit-format-${id}`} className={labelStyles}>{messages.savedMethods.bankFormat}</label>
            <Select id={`deposit-format-${id}`} value={bankFormat} onChange={(event) => setBankFormat(event.target.value as "iban" | "account")}>
              <option value="iban">{messages.savedMethods.formatIban}</option>
              <option value="account">{messages.savedMethods.formatAccount}</option>
            </Select>
          </div>
          <FormField key="accountHolder" name="accountHolder" id={`deposit-holder-${id}`} label={text.accountHolder} maxLength={120} required autoComplete="off"
            defaultValue={value("accountHolder")} error={errors.accountHolder} />
          {bankFormat === "iban" ? (
            <FormField key="iban" name="iban" id={`deposit-iban-${id}`} label={text.iban} required autoComplete="off" spellCheck={false}
              defaultValue={values.iban ?? (account?.iban ? formatIban(account.iban) : "")} error={errors.iban} />
          ) : (
            <FormField key="accountNumber" name="accountNumber" id={`deposit-number-${id}`} label={messages.savedMethods.accountNumber} required autoComplete="off"
              spellCheck={false} maxLength={40} defaultValue={value("accountNumber")} error={errors.accountNumber} />
          )}
          <FormField key="bic" name="bic" id={`deposit-bic-${id}`} label={bankFormat === "iban" ? text.bic : messages.savedMethods.bic} maxLength={11}
            required={bankFormat === "account"} autoComplete="off" spellCheck={false} defaultValue={value("bic")} error={errors.bic} />
          <FormField key="bankName" name="bankName" id={`deposit-bank-${id}`} label={bankFormat === "iban" ? text.bankName : messages.savedMethods.bankName} maxLength={120}
            required={bankFormat === "account"} autoComplete="off" defaultValue={value("bankName")} error={errors.bankName} />
          <div>
            <label htmlFor={`deposit-logo-${id}`} className={labelStyles}>{text.logo}</label>
            <div className="flex items-center gap-3">
              {account?.logo ? <AccountLogo account={account} className="size-10" /> : null}
              <input id={`deposit-logo-${id}`} name="logo" type="file" accept={LOGO_TYPES.join(",")}
                aria-describedby={`deposit-logo-${id}-hint`} className="min-w-0 text-sm text-muted file:mr-3 file:rounded-xs file:border-0 file:bg-accent-400 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-accent-ink" />
            </div>
            <p id={`deposit-logo-${id}-hint`} className="mt-1 text-xs text-subtle">{text.logoHint}</p>
            {account?.logo ? (
              <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name="removeLogo" />{text.logoRemove}</label>
            ) : null}
            {errors.logo ? <p role="alert" className="mt-1 text-sm text-loss">{errors.logo}</p> : null}
          </div>
        </>
      ) : (
        <>
          <div>
            <label htmlFor={`deposit-coin-${id}`} className={labelStyles}>{text.coin}</label>
            <Select id={`deposit-coin-${id}`} name="asset" defaultValue={value("asset") || DEPOSIT_COINS[0]}>
              {DEPOSIT_COINS.map((coin) => <option key={coin} value={coin}>{coinLabel(coin)}</option>)}
            </Select>
            {errors.asset ? <p className="text-sm text-loss">{errors.asset}</p> : null}
          </div>
          <FormField key="memo" name="memo" id={`deposit-memo-${id}`} label={text.memo} maxLength={64} autoComplete="off" spellCheck={false}
            defaultValue={value("memo")} error={errors.memo} />
          <FormField key="walletAddress" name="walletAddress" id={`deposit-address-${id}`} label={text.walletAddressLabel} required maxLength={128} autoComplete="off"
            spellCheck={false} defaultValue={value("walletAddress")} error={errors.walletAddress} className="sm:col-span-2" />
        </>
      )}
      <FormField name="minAmount" id={`deposit-min-${id}`} label={text.minAmount} inputMode="decimal" autoComplete="off"
        defaultValue={values.minAmount ?? amountInput(account?.minAmountCents)} error={errors.minAmount} />
      <FormField name="maxAmount" id={`deposit-max-${id}`} label={text.maxAmount} inputMode="decimal" autoComplete="off"
        defaultValue={values.maxAmount ?? amountInput(account?.maxAmountCents)} error={errors.maxAmount} />
      <p className="-mt-2 text-xs text-subtle sm:col-span-2">{text.amountRangeHint}</p>
      <FormField name="referencePrefix" id={`deposit-prefix-${id}`} label={text.referencePrefix} maxLength={40}
        autoComplete="off" defaultValue={value("referencePrefix")} error={errors.referencePrefix} className="sm:col-span-2" />
      <FormField name="note" id={`deposit-note-${id}`} label={text.note} hint={text.noteHint} maxLength={300} defaultValue={value("note")} error={errors.note}
        className="sm:col-span-2" />
      </div>
      {/* Password and save on one row, the button lined up with the field. */}
      <div className="grid grid-cols-1 items-end gap-4 border-t border-line pt-4 sm:grid-cols-2">
        <PasswordField name="currentPassword" id={`deposit-password-${id}`} label={text.passwordLabel} autoComplete="current-password" required error={errors.currentPassword} />
        <SubmitButton pendingLabel={text.saving}>{text.save}</SubmitButton>
      </div>
    </form>
  );
}

/** Activate, or deactivate after confirming. */
function StatusButton({ account }: { account: DepositAccount }) {
  const messages = useMessages();
  const text = messages.receiving;
  const [state, formAction] = useActionState(setDepositAccountActiveAction.bind(null, account.id, !account.active), idleActionState);
  const { formRef, dialogRef, onSubmit, confirm } = useConfirmation(account.active);
  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} className="flex flex-col items-end gap-1">
      <SubmitButton size="sm" variant="secondary" pendingLabel={text.saving}>{account.active ? text.deactivate : text.activate}</SubmitButton>
      {state.status === "error" ? <p role="alert" className="text-xs text-loss">{state.message}</p> : null}
      {account.active ? (
        <ConfirmDialog dialogRef={dialogRef} title={text.deactivateTitle(account.label)} confirmLabel={text.deactivate}
          cancelLabel={messages.common.cancel} onConfirm={confirm}>
          {text.deactivateBody}
        </ConfirmDialog>
      ) : null}
    </form>
  );
}

function DeleteButton({ account }: { account: DepositAccount }) {
  const messages = useMessages();
  const text = messages.receiving;
  // The confirmation toasts as soon as the server answers: this row is gone once the account is deleted.
  const deleteAction = useMemo(() => withSuccessToast(deleteDepositAccountAction.bind(null, account.id)), [account.id]);
  const [state, formAction] = useActionState(deleteAction, idleActionState);
  const { formRef, dialogRef, onSubmit, confirm } = useConfirmation(true);
  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} className="flex flex-col items-end gap-1">
      <SubmitButton size="sm" variant="danger" pendingLabel={text.saving}>{text.delete}</SubmitButton>
      {state.status === "error" ? <p role="alert" className="text-xs text-loss">{state.message}</p> : null}
      <ConfirmDialog dialogRef={dialogRef} title={text.deleteTitle(account.label)} confirmLabel={text.delete}
        cancelLabel={messages.admin.investorDetail.cancel} onConfirm={confirm}>
        {text.deleteBody}
      </ConfirmDialog>
    </form>
  );
}

/** "Add deposit account" for the card header: opens the form in a modal, which closes once the account is saved. */
export function AddDepositAccountButton() {
  const messages = useMessages();
  const text = messages.receiving;
  return (
    <Popup size="form" title={text.add} description={text.securityNote} triggerLabel={text.add} triggerTitle={text.add}
      trigger={<><Icon name="plusCircle" className="size-4" /><span className="max-sm:sr-only">{messages.common.add}</span></>} triggerClassName={buttonStyles({ size: "sm" })}>
      {(close) => <DepositAccountForm onSaved={close} />}
    </Popup>
  );
}

/** Admin, Pool page: the deposit accounts investors can choose, with edit, show/hide and delete (unused only). */
export function DepositAccountsManager({ accounts, usedIds }: { accounts: DepositAccount[]; usedIds: string[] }) {
  const text = useMessages().receiving;
  const rangeText = (account: DepositAccount) => {
    const range = amountRangeLabel(account, { upTo: text.rangeUpTo, from: text.rangeFrom });
    return range ? text.rangeLabel(range) : null;
  };
  const used = new Set(usedIds);
  return (
    <div className="space-y-5">
      {/* The add button sits beside the note on adding and changing accounts. */}
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-muted">{text.securityNote}</p>
        <div className="shrink-0"><AddDepositAccountButton /></div>
      </div>
      {accounts.length === 0 ? <p className="rounded-lg bg-well p-4 text-sm text-muted">{text.empty}</p> : (
        <ul className="divide-y divide-line rounded-lg ring-1 ring-line">
          {accounts.map((account) => (
            <li key={account.id} className="flex items-start gap-3 p-3">
              <AccountLogo account={account} muted={!account.active} className={cn("size-10", !account.active && "opacity-60")} />
              {/* Buttons sit right of the details where there is room, otherwise below them, lined up with the name. */}
              <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3 gap-y-2">
                <div className="min-w-48 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-fg">
                    {account.label}
                    <Badge tone={account.active ? "success" : "neutral"}>{account.active ? text.statusActive : text.statusInactive}</Badge>
                    {used.has(account.id) ? <Badge tone="info">{text.inUse}</Badge> : null}
                  </p>
                  {/* Breaks at spaces first (IBAN groups); long wallet addresses still wrap anywhere. */}
                  <p className="reference mt-0.5 text-xs wrap-anywhere text-muted">{depositAccountDetails(account)}</p>
                  {rangeText(account) ? <p className="mt-0.5 text-xs font-medium text-fg">{rangeText(account)}</p> : null}
                {account.note ? <p className="mt-0.5 text-xs text-subtle">{account.note}</p> : null}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <Popup size="form" title={text.editTitle(account.label)} trigger={text.edit} triggerClassName={buttonStyles({ size: "sm", variant: "secondary" })}>
                    {(close) => <DepositAccountForm account={account} onSaved={close} />}
                  </Popup>
                  <StatusButton account={account} />
                  {used.has(account.id) ? null : <DeleteButton account={account} />}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
