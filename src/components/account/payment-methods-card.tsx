import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { formatPayoutDestination } from "@/lib/iban";
import { payoutLabel } from "@/lib/payment-rails";
import { PAYMENT_METHOD_LIMITS, paymentMethodKind } from "@/lib/saved-payment-methods";
import { getPayoutPlan } from "@/server/queries/investor-options";
import { listPaymentMethods, usesMethod, type SavedPaymentMethod } from "@/server/services/payment-methods";
import { AddPaymentMethodForm, RemovePaymentMethodForm } from "./payment-method-forms";

/** One saved method as a line: route and coin, then holder and IBAN or the full address. */
export function SavedMethodLine({ method, names, internationalName }: { method: SavedPaymentMethod; names: Record<"bank_transfer" | "crypto" | "exchange" | "internal", string>; internationalName: string }) {
  return (
    <span className="min-w-0">
      <span className="block font-semibold text-fg">{payoutLabel(names, internationalName, method)}</span>
      <span className="block text-sm break-all text-muted">
        {formatPayoutDestination(method)}
      </span>
    </span>
  );
}

/** The investor's payout accounts on the profile: list, remove, add (3 SEPA, 5 wallet or exchange addresses). */
export async function PaymentMethodsCard({ accountId }: { accountId: string }) {
  const [{ messages }, methods, plan] = await Promise.all([getI18n(), listPaymentMethods(accountId), getPayoutPlan(accountId)]);
  const text = messages.savedMethods;
  const sepa = methods.filter(method => paymentMethodKind(method.method) === "sepa").length;
  const wallets = methods.length - sepa;

  return (
    <Card id="payment-methods" className="min-w-0 scroll-mt-20 lg:max-w-xl wide:max-w-none">
      <CardHeader title={text.title} description={text.description} icon="wallet" />
      <CardContent className="space-y-4">
        <p className="text-sm text-muted">{text.securityNote}</p>
        <p className="label-caps text-subtle">{text.count(sepa, wallets)}</p>
        {methods.length === 0 ? <p className="text-sm text-muted">{text.empty}</p> : (
          <ul className="divide-y divide-line rounded-lg ring-1 ring-line">
            {methods.map(method => (
              <li key={method.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                <SavedMethodLine method={method} names={messages.paymentMethods} internationalName={text.internationalBank} />
                <div className="flex flex-wrap items-center gap-2">
                  {plan && usesMethod(plan, method) ? <Badge>{text.inPlan}</Badge> : null}
                  {method.method === "bank_transfer" && !method.accountHolder ? <Badge>{text.holderMissing}</Badge> : null}
                  <RemovePaymentMethodForm id={method.id} label={payoutLabel(messages.paymentMethods, text.internationalBank, method)} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <details className="border-t border-line pt-4" open={methods.length === 0}>
          <summary className="cursor-pointer py-2 text-sm font-semibold text-accent-400">{text.add}</summary>
          <div className="mt-4">
            <AddPaymentMethodForm sepaFull={sepa >= PAYMENT_METHOD_LIMITS.sepa} walletFull={wallets >= PAYMENT_METHOD_LIMITS.wallet} />
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
