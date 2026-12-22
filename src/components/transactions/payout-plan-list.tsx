"use client";

import { useActionState, useMemo } from "react";
import { removePayoutPlanAction } from "@/actions/transactions";
import { ActionStateAlert, withSuccessToast } from "@/components/ui/action-state-alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormatter, useMessages } from "@/i18n/client";
import { idleActionState } from "@/lib/action-state";
import { coinSymbol } from "@/lib/crypto-value";
import { formatPayoutDestination } from "@/lib/iban";
import { paymentLabel } from "@/lib/payment-rails";
import type { PayoutPlan } from "@/server/queries/investor-options";
import { CryptoValueCard } from "./crypto-value-card";

/** The investor's monthly payout instructions; a split payout lists one row per account, each removable on its own. */
export function PayoutPlanList({ plans }: { plans: PayoutPlan[] }) {
  const options = useMessages().investorOptions;
  const format = useFormatter();
  if (plans.length === 0) return <p className="text-sm text-muted">{options.current} · {options.none}</p>;
  const totalCents = plans.every(plan => plan.amountCents !== null) ? plans.reduce((sum, plan) => sum + (plan.amountCents ?? 0), 0) : null;
  return (
    <div className="flex flex-col gap-2">
      <p className="label-caps text-muted">{plans.length > 1 ? options.currentMany : options.current}</p>
      <ul className="divide-y divide-line rounded-lg ring-1 ring-line">
        {plans.map(plan => <PlanRow key={plan.id} plan={plan} />)}
      </ul>
      {plans.length > 1 && totalCents !== null ? <p className="text-sm text-muted">{options.perMonth(format.currency(totalCents))}</p> : null}
    </div>
  );
}

function PlanRow({ plan }: { plan: PayoutPlan }) {
  const messages = useMessages();
  const options = messages.investorOptions;
  const format = useFormatter();
  const removeAction = useMemo(() => withSuccessToast(removePayoutPlanAction.bind(null, plan.id)), [plan.id]);
  const [state, formAction] = useActionState(removeAction, idleActionState);
  const coin = plan.method === "bank_transfer" ? null : coinSymbol(plan.asset);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-3">
      <span className="min-w-0 text-sm">
        <span className="block font-semibold text-fg">
          {options[plan.mode]}{plan.amountCents ? ` · ${format.currency(plan.amountCents)}` : ""}
        </span>
        <span className="block break-all text-muted">
          {paymentLabel(messages.paymentMethods, plan.method, plan.asset)} · {formatPayoutDestination(plan)} · {options.start} {format.calendarDate(plan.startsOn)}
        </span>
        {coin && plan.asset && plan.amountCents ? (
          <CryptoValueCard coin={coin} asset={plan.asset} amountCents={plan.amountCents} className="mt-1.5 items-start" />
        ) : null}
      </span>
      <form action={formAction}>
        <SubmitButton variant="secondary" size="sm" pendingLabel={options.planRemoving}>{options.planRemove}</SubmitButton>
      </form>
      <ActionStateAlert state={state} />
    </li>
  );
}
