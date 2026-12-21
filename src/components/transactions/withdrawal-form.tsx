"use client";

import { useActionState, useState } from "react";
import { withdrawalAction } from "@/actions/transactions";
import { ActionStateAlert } from "@/components/ui/alert";
import { Icon } from "@/components/ui/icon";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormatter, useLocale, useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import { FEE_PERCENT, maxWithdrawalPayoutCents, withdrawalFeeCents } from "@/lib/fees";
import { parseAmountToCents } from "@/lib/money";
import type { PoolSettings } from "@/lib/pool-settings";
import { PAYOUT_DEADLINE_DAYS } from "@/lib/returns";
import { Select } from "@/components/ui/select";
import type { SavedPaymentMethod } from "@/server/services/payment-methods";
import { SavedPayoutMethods } from "./saved-payout-methods";
import { MIN_PAYOUT, WEEKLY_PAYOUT_CAP, MONTHLY_SEPA_CAP } from "@/lib/payment-rails";
import { AmountField } from "./amount-field";
import { Breakdown, ProjectedBalance } from "./breakdown";

const QUICK_ADDS = [50_000, 100_000, 500_000];

type WithdrawalFormProps = {
  idempotencyKey: string;
  balanceCents: number;
  /** Balance minus capital in the minimum term; payout plus fee must fit into it. */
  availableCents: number;
  /** The investor's saved payout methods; payouts can only go to one of these. */
  paymentMethods: SavedPaymentMethod[];
  settings: Pick<PoolSettings, "withdrawalMinCents" | "withdrawalMaxCents">;
};

export function WithdrawalForm({ idempotencyKey, balanceCents, availableCents, settings, paymentMethods }: WithdrawalFormProps) {
  const { withdrawals: text, investorOptions: options } = useMessages();
  const [mode, setMode] = useState("once");
  const locale = useLocale();
  const format = useFormatter();
  const [state, formAction] = useActionState(withdrawalAction, idleActionState);
  const fieldErrors = fieldErrorsOf(state);
  const values = submittedValuesOf(state);
  const [methodId, setMethodId] = useState(() => paymentMethods.find(saved => saved.id === values.paymentMethodId)?.id ?? paymentMethods[0]?.id ?? "");
  const method = paymentMethods.find(saved => saved.id === methodId)?.method ?? "bank_transfer";
  const needsMethod = mode !== "reinvest" && paymentMethods.length === 0;
  const [amountText, setAmountText] = useState(values.amount ?? "");

  const amountCents = parseAmountToCents(amountText, locale);
  const feeCents = amountCents === null ? 0 : withdrawalFeeCents(amountCents, method);
  const debitCents = amountCents === null ? 0 : amountCents + feeCents;
  const limits = { minCents: MIN_PAYOUT, maxCents: Math.min(settings.withdrawalMaxCents, method === "bank_transfer" ? MONTHLY_SEPA_CAP : WEEKLY_PAYOUT_CAP) };
  const maxPayoutCents = Math.min(maxWithdrawalPayoutCents(availableCents, method), limits.maxCents);

  return (
    <form action={formAction} onReset={() => { if (state.status === "success") setAmountText(""); }} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <ActionStateAlert state={state} />
      <label>{options.mode}<Select name="mode" value={mode} onChange={event => setMode(event.target.value)}>
        {(["once", "fixed", "rewards", "reinvest"] as const).map(key => <option key={key} value={key}>{options[key]}</option>)}
      </Select></label>
      <p className="text-sm text-muted">{options.limitHint}</p>
      {(mode === "fixed" || mode === "rewards") && <p className="text-sm text-muted">{options.monthlyHint} {mode === "fixed" ? options.splitHint : options.rewardsReplaces}</p>}
      {mode !== "rewards" && mode !== "reinvest" && !needsMethod && <AmountField
        label={text.amount}
        value={amountText}
        onChange={setAmountText}
        limits={limits}
        quickAdds={QUICK_ADDS}
        maxCents={mode === "once" ? maxPayoutCents : limits.maxCents}
        placeholder={text.amountPlaceholder}
        hint={mode === "once" ? text.maxPayout(format.currency(maxPayoutCents)) : undefined}
        error={fieldErrors.amount ?? fieldErrors.idempotencyKey}
      />}
      {mode !== "reinvest" && (
        <SavedPayoutMethods
          methods={paymentMethods}
          value={methodId}
          onChange={setMethodId}
          describe={(option) => FEE_PERCENT[option] === 0 ? text.noFee : text.feeShare(format.percent(FEE_PERCENT[option]))}
          errors={fieldErrors}
          payout={mode === "rewards" ? options.rewards : amountCents === null ? "" :
            `${mode === "fixed" ? options.fixed : options.once} · ${format.currency(amountCents)}`}
        />
      )}
      {(mode === "once" || mode === "fixed") && !needsMethod && <><Breakdown
        rows={[
          { label: text.feeLabel, value: feeCents > 0 ? format.currency(feeCents) : text.noFee },
          { label: text.debitLabel, value: format.currency(debitCents) },
          { label: text.payoutLabel, value: text.payoutValue(PAYOUT_DEADLINE_DAYS) },
        ]}
      />
      {mode === "once" && <ProjectedBalance label={text.newBalance} value={format.currency(Math.max(0, balanceCents - debitCents))} />}</>}
      {/* Without a saved method only the hint above shows; reinvesting needs no method. */}
      {!needsMethod && <>
        {/* Grows instead of clipping when the amount wraps the label on narrow phones. */}
        <SubmitButton size="lg" className="h-auto min-h-14 w-full py-2 text-base" pendingLabel={text.pending}>
          <Icon name="lock" className="size-5" />
          {mode !== "once" ? options.save : amountCents !== null ? text.submitAmount(format.currency(amountCents)) : text.submit}
        </SubmitButton>
        <p className="label-caps flex items-center justify-center gap-1.5 text-center text-subtle">
          <Icon name="shieldCheck" className="size-4" />
          {text.ledgerNote}
        </p>
        {mode === "once" && <p className="text-[13px] leading-relaxed text-subtle">{text.info}</p>}
      </>}
    </form>
  );
}
