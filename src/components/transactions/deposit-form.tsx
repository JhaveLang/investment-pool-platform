"use client";

import { useActionState, useState } from "react";
import { depositAction } from "@/actions/transactions";
import { ActionStateAlert, Alert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { Popup } from "@/components/ui/popup";
import { Icon } from "@/components/ui/icon";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormatter, useLocale, useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import { depositFeeCents, FEE_PERCENT } from "@/lib/fees";
import { parseAmountToCents } from "@/lib/money";
import type { AmountLimits } from "@/lib/pool-settings";
import { accountsFor, amountRangeLabel, preferredAccounts, type DepositAccount } from "@/lib/deposit-accounts";
import { coinLabel } from "@/lib/payment-rails";
import { cn } from "@/lib/cn";
import type { PromoOffer } from "@/server/db/schema";
import { ACCRUAL_DELAY_DAYS, MINIMUM_TERM_DAYS } from "@/lib/returns";
import { todayIsoDate } from "@/lib/calendar";
import { estimatedPromoMaturityOn } from "@/lib/promo";
import { CoinField } from "./coin-field";
import { AmountField } from "./amount-field";
import { FormField } from "@/components/ui/form-field";
import { Breakdown, ProjectedBalance } from "./breakdown";
import { initialPaymentMethod, PaymentMethodPicker } from "./payment-method-picker";
import { AccountLogo } from "./account-logo";
import { DepositAccountBox } from "./deposit-account-box";
import { ReportSentButton } from "./report-sent-button";
import { SuccessDialog } from "@/components/ui/success-dialog";

const QUICK_ADDS = [100_000, 500_000, 1_000_000];

type DepositFormProps = {
  /** Generated per page render, so a double submit books only once. */
  idempotencyKey: string;
  balanceCents: number;
  existingInvestor: boolean;
  limits: AmountLimits;
  promos: Pick<PromoOffer, "id" | "name" | "bookingUntil" | "minDepositCents" | "maxDepositCents" | "termMonths" | "totalReturnBps">[];
  /** The pool's active deposit accounts; the investor picks one for the chosen method and coin. */
  accounts: DepositAccount[];
};

export function DepositForm({ idempotencyKey, balanceCents, existingInvestor, limits, promos, accounts }: DepositFormProps) {
  const { deposits: text, investorOptions: options, receiving: receivingText } = useMessages();
  const locale = useLocale();
  const format = useFormatter();
  const [state, formAction] = useActionState(depositAction, idleActionState);
  const fieldErrors = fieldErrorsOf(state);
  const values = submittedValuesOf(state);
  const [method, setMethod] = useState(() => initialPaymentMethod(values.method));
  const [amountText, setAmountText] = useState(values.amount ?? "");
  const [otherCoin, setOtherCoin] = useState(false);
  const [coin, setCoin] = useState(values.asset ?? "");
  const [chosenId, setChosenId] = useState(values.depositAccountId ?? "");
  const amountCents = parseAmountToCents(amountText, locale);
  // Accounts for the chosen method, coin and amount: an account with a deposit range shows only for amounts inside it,
  // and the narrowest fitting range is required (e.g. the 400–750 € account for 500 €). One is preselected, several
  // equally general ones are a choice. None until a coin is chosen.
  const coinChosen = method === "bank_transfer" || (Boolean(coin) && coin !== "other");
  const forMethod = coinChosen ? accountsFor(accounts, method, coin) : [];
  const accountOptions = coinChosen ? preferredAccounts(accountsFor(accounts, method, coin, amountCents)) : [];
  const accountHint = forMethod.length > 0 && accountOptions.length === 0
    ? (amountCents === null ? receivingText.enterAmountFirst : receivingText.noAccountForAmount)
    : null;
  const rangeOf = (option: (typeof accounts)[number]) => {
    const range = amountRangeLabel(option, { upTo: receivingText.rangeUpTo, from: receivingText.rangeFrom });
    return range ? receivingText.rangeLabel(range) : null;
  };
  const selected = accountOptions.find((option) => option.id === chosenId) ?? (accountOptions.length === 1 ? accountOptions[0] : undefined);
  // After a deposit is recorded: where to send it, with its reference.
  const submitted = state.status === "success" ? state.data : undefined;
  const submittedAccount = accounts.find((account) => account.id === submitted?.depositAccountId);
  const [promoOfferId, setPromoOfferId] = useState(values.promoOfferId ?? "");
  const selectedPromo = promos.find((promo) => promo.id === promoOfferId);
  const currentLimits = selectedPromo
    ? { minCents: selectedPromo.minDepositCents, maxCents: selectedPromo.maxDepositCents }
    : method === "bank_transfer" ? {minCents: Math.max(limits.minCents, existingInvestor ? 10_000 : 80_000), maxCents: Math.min(100_000, limits.maxCents)} : limits;

  const feeCents = amountCents === null ? 0 : depositFeeCents(amountCents, method);
  const creditedCents = amountCents === null ? 0 : amountCents - feeCents;

  return (
    <div className="flex flex-col gap-5">
      {submitted?.reference ? (
        <BookedDeposit key={submitted.reference} reference={submitted.reference} depositId={submitted.depositId ?? ""}
          bookedMessage={state.status === "success" ? state.message : ""} account={submittedAccount}
          amountCents={Number(submitted.amountCents) || undefined} />
      ) : null}
    <form action={formAction} onReset={() => setAmountText("")} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <ActionStateAlert state={state.status === "success" ? idleActionState : state} />
      {promos.length > 0 ? (
        <label className="block space-y-1.5 text-sm font-medium text-fg">
          <span>{text.promoChoice}</span>
          <select name="promoOfferId" value={promoOfferId} onChange={(event) => setPromoOfferId(event.target.value)} className="w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm text-fg focus:border-accent-400 focus:outline-none focus:ring-2 focus:ring-accent-400/30">
            <option value="">{text.standardDeposit}</option>
            {promos.map((promo) => <option key={promo.id} value={promo.id}>{promo.name} · {format.rate(promo.totalReturnBps * 100)} · {text.promoTermValue(format.month(estimatedPromoMaturityOn(todayIsoDate(), promo.termMonths, 0).slice(0, 7)))}</option>)}
          </select>
        </label>
      ) : <input type="hidden" name="promoOfferId" value="" />}
      {selectedPromo ? <p className="rounded-lg bg-well px-3.5 py-2.5 text-[13px] leading-relaxed text-muted">{text.promoTerms(format.currency(selectedPromo.minDepositCents), format.currency(selectedPromo.maxDepositCents), selectedPromo.termMonths, format.rate(selectedPromo.totalReturnBps * 100), selectedPromo.bookingUntil ? format.calendarDate(selectedPromo.bookingUntil) : "—")}</p> : null}
      <PaymentMethodPicker
        legend={text.method}
        value={method}
        onChange={nextMethod => { setMethod(nextMethod); if (nextMethod === "bank_transfer") setOtherCoin(false); }}
        describe={(option) => text.creditShare(format.percent(100 - FEE_PERCENT[option]))}
        error={fieldErrors.method}
      />
      <p className="text-sm text-muted">{options.cap}</p>
      {method === "bank_transfer" ? <p className="text-sm text-muted">{existingInvestor ? options.existingSepa : options.newSepa}</p> : <CoinField deposit onOtherChange={setOtherCoin} onCoinChange={setCoin} value={values.asset} error={fieldErrors.asset} />}
      <AmountField
        label={text.amount}
        value={amountText}
        onChange={setAmountText}
        limits={currentLimits}
        quickAdds={QUICK_ADDS}
        placeholder={text.amountPlaceholder}
        error={fieldErrors.amount ?? fieldErrors.idempotencyKey}
      />
      <FormField name="payerName" label={method === "bank_transfer" ? text.payerNameBank : text.payerNameWallet} hint={text.payerNameHint}
        maxLength={120} autoComplete="name" required defaultValue={values.payerName} error={fieldErrors.payerName} />
      {coinChosen && accountOptions.length > 1 ? (
        <fieldset className="min-w-0">
          <legend className="label-caps mb-2 block text-muted">{receivingText.chooseAccount}</legend>
          <div className="flex flex-col gap-2">
            {accountOptions.map((option) => {
              const isSelected = option.id === selected?.id;
              return (
                <label key={option.id} className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-lg p-3 ring-1 transition-colors ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-400",
                  isSelected ? "bg-accent-400 text-accent-ink ring-accent-400" : "bg-raised text-fg ring-transparent hover:bg-overlay",
                )}>
                  <input type="radio" name="depositAccountId" value={option.id} checked={isSelected} onChange={() => setChosenId(option.id)} className="sr-only" />
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", isSelected ? "bg-white/90" : "bg-overlay")}>
                    <AccountLogo account={option} className="size-9" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[15px] font-semibold">{option.label}</span>
                    <span className={cn("block text-xs", !isSelected && "text-subtle")}>
                      {[option.kind === "bank" ? option.bankName : option.asset ? coinLabel(option.asset) : null, rangeOf(option), option.note].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full ring-1", isSelected ? "ring-accent-ink" : "ring-line-strong")}>
                    {isSelected ? (
                      <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3}>
                        <path d="m6 12.5 4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
          {fieldErrors.depositAccountId ? <p role="alert" className="mt-2 text-sm text-loss">{fieldErrors.depositAccountId}</p> : null}
        </fieldset>
      ) : selected ? <input type="hidden" name="depositAccountId" value={selected.id} /> : null}
      {accountHint ? <p className="rounded-lg bg-well px-3.5 py-2.5 text-sm text-muted">{accountHint}</p> : null}
      <Breakdown
        rows={[
          {
            label: text.feeLabel,
            value: feeCents > 0 ? format.currency(feeCents) : text.noFee,
          },
          { label: text.creditedLabel, value: format.currency(creditedCents), emphasis: creditedCents > 0 },
          selectedPromo
            ? { label: text.accrualLabel, value: text.promoMaturityReturn(format.rate(selectedPromo.totalReturnBps * 100)) }
            : { label: text.accrualLabel, value: text.accrualValue(ACCRUAL_DELAY_DAYS) },
          selectedPromo
            ? { label: text.termLabel, value: text.promoTermValue(format.month(estimatedPromoMaturityOn(todayIsoDate(), selectedPromo.termMonths, 0).slice(0, 7))) }
            : { label: text.termLabel, value: text.termValue(MINIMUM_TERM_DAYS) },
        ]}
      />
      <ProjectedBalance label={text.newBalance} value={format.currency(balanceCents + creditedCents)} />
      <SubmitButton disabled={method !== "bank_transfer" && otherCoin} size="lg" className="h-14 w-full text-base" pendingLabel={text.pending}>
        <Icon name="lock" className="size-5" />
        {amountCents !== null ? text.submitAmount(format.currency(amountCents)) : text.submit}
      </SubmitButton>
      <p className="label-caps flex items-center justify-center gap-1.5 text-center text-subtle">
        <Icon name="shieldCheck" className="size-4" />
        {text.ledgerNote}
      </p>
      <p className="text-[13px] leading-relaxed text-subtle">{selectedPromo ? text.promoDepositInfo : text.info}</p>
    </form>
    </div>
  );
}

/**
 * After booking: the payment window opens by itself with the bank details. "Ich habe das Geld überwiesen" reports the
 * transfer, closes the window and shows the confirmation; until then a button reopens the window.
 */
function BookedDeposit({ reference, depositId, bookedMessage, account, amountCents }: {
  reference: string; depositId: string; bookedMessage: string; account: DepositAccount | undefined; amountCents: number | undefined;
}) {
  const { receiving: receivingText, deposits: text } = useMessages();
  const format = useFormatter();
  const [reported, setReported] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const success = (
    <SuccessDialog open={showSuccess} title={text.successTitle} closeLabel={text.successDone} onClose={() => setShowSuccess(false)}>
      {text.successBody(format.currency(amountCents ?? 0))}
    </SuccessDialog>
  );
  if (reported) return <>{success}<Alert tone="success">{reported}</Alert></>;
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="success">{bookedMessage}</Alert>
      <Popup size="form" initiallyOpen title={receivingText.bookedTitle} description={receivingText.bookedDescription}
        trigger={<><Icon name="bank" className="size-4" />{receivingText.showDetails}</>} triggerClassName={buttonStyles({ variant: "secondary", size: "sm", className: "self-start" })}>
        {(close) => (
          <>
            <DepositAccountBox account={account} reference={reference} amountCents={amountCents} />
            {depositId ? <ReportSentButton depositId={depositId} onReported={(message) => { close(); setReported(message); setShowSuccess(true); }} /> : null}
          </>
        )}
      </Popup>
    </div>
  );
}
