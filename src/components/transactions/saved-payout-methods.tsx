"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { CoinLogo, hasCoinLogo } from "@/components/ui/coin-logo";
import { buttonStyles } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import type { FieldErrors } from "@/lib/action-state";
import { cn } from "@/lib/cn";
import type { PaymentMethod } from "@/lib/fees";
import { formatPayoutDestination } from "@/lib/iban";
import { bankAddressMissing } from "@/lib/payout-destination";
import { payoutLabel } from "@/lib/payment-rails";
import { maskAccountNumber, maskIban, maskWalletAddress } from "@/lib/saved-payment-methods";
import type { SavedPaymentMethod } from "@/server/services/payment-methods";
import { HolderNameDialog } from "./holder-name-dialog";

const methodIcons: Record<PaymentMethod, IconName> = { bank_transfer: "bank", crypto: "wallet", exchange: "swap" };

type Props = {
  methods: SavedPaymentMethod[];
  value: string;
  onChange: (id: string) => void;
  /** Short fee note per route, e.g. "Gebühr 2 %". */
  describe: (method: PaymentMethod) => string;
  /** "Einmalige Auszahlung · 500,00 €" once an amount is entered; the confirmation appears then. */
  payout: string;
  errors: FieldErrors;
};

/** A method saved before the holder's name, or (bank) their address, was asked lacks it; the payout needs it first. */
function needsDetails(method: SavedPaymentMethod) {
  return !method.accountHolder || bankAddressMissing(method);
}

/** Payouts go only to a saved method: pick one (submitted as `paymentMethodId`), then confirm the destination. */
export function SavedPayoutMethods({ methods, value, onChange, describe, payout, errors }: Props) {
  const messages = useMessages();
  const text = messages.savedMethods;
  const selected = methods.find(method => method.id === value);
  // A method saved before names were required asks for the account name in a window, right when it is picked.
  const [askNameFor, setAskNameFor] = useState<string | null>(null);
  const choose = (id: string) => {
    onChange(id);
    if (methods.some(method => method.id === id && needsDetails(method))) setAskNameFor(id);
  };
  // A payout refused for the missing name opens the window too, once per refusal.
  const [dismissedErrors, setDismissedErrors] = useState<FieldErrors | null>(null);
  const refusedForName = errors.paymentMethodId && selected && needsDetails(selected) && dismissedErrors !== errors ? selected.id : null;
  const askedMethod = methods.find(method => method.id === (askNameFor ?? refusedForName) && needsDetails(method));
  const closeNameWindow = () => { setAskNameFor(null); setDismissedErrors(errors); };

  if (methods.length === 0) {
    return (
      <div className="rounded-lg bg-well p-4 text-sm">
        <p>{text.noneYet}</p>
        <Link href="/profile#payment-methods" className={cn(buttonStyles({ size: "sm" }), "mt-3")}>{text.manage}</Link>
      </div>
    );
  }
  const destinationOf = (method: SavedPaymentMethod) => formatPayoutDestination(method);
  // Cards show start and end (where two accounts at the same bank differ); the confirmation shows it in full.
  const shortDestinationOf = (method: SavedPaymentMethod) => method.iban ? [method.accountHolder, maskIban(method.iban)].filter(Boolean).join(" · ")
    : method.accountNumber ? [method.accountHolder, maskAccountNumber(method.accountNumber), method.bic].filter(Boolean).join(" · ")
    : [maskWalletAddress(method.walletAddress ?? ""), method.memo ? `Memo ${method.memo}` : null].filter(Boolean).join(" · ");

  return (
    <>
      {/* min-w-0: a fieldset otherwise grows to its content and pushes long addresses past the card. */}
      <fieldset className="min-w-0" aria-describedby={errors.paymentMethodId ? "field-payment-method-error" : undefined}>
        <legend className="label-caps mb-2 block text-muted">{text.choose}</legend>
        <div className="flex flex-col gap-2">
          {methods.map(method => {
            const isSelected = method.id === value;
            return (
              <label key={method.id} className={cn(
                "flex cursor-pointer items-center gap-3 rounded-lg p-3 ring-1 transition-colors ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-400",
                isSelected ? "bg-accent-400 text-accent-ink ring-accent-400" : "bg-raised text-fg ring-transparent hover:bg-overlay",
              )}>
                <input type="radio" name="paymentMethodId" value={method.id} checked={isSelected} onChange={() => choose(method.id)} className="sr-only" />
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", isSelected ? "bg-white/15" : "bg-overlay text-muted")}>
                  {method.method !== "bank_transfer" && hasCoinLogo(method.asset)
                    ? <CoinLogo asset={method.asset} className="size-8" />
                    : <Icon name={methodIcons[method.method]} className="size-5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[15px] font-semibold">{payoutLabel(messages.paymentMethods, text.internationalBank, method)}</span>
                  <span className={cn("block truncate text-xs", !isSelected && "text-subtle")}>{shortDestinationOf(method)}</span>
                  <span className={cn("block text-xs", !isSelected && "text-subtle")}>{describe(method.method)}</span>
                </span>
                {needsDetails(method) ? (
                  <button type="button" onClick={(event) => { event.preventDefault(); choose(method.id); }}
                    className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset",
                      isSelected ? "bg-white/15 text-accent-ink ring-white/30 hover:bg-white/25" : "bg-warn/10 text-warn ring-warn/30 hover:bg-warn/20")}>
                    {method.accountHolder ? text.addressAddShort : text.holderAddShort}
                  </button>
                ) : null}
              </label>
            );
          })}
        </div>
        {errors.paymentMethodId ? <p id="field-payment-method-error" role="alert" className="mt-2 text-sm text-loss">{errors.paymentMethodId}</p> : null}
        <Link href="/profile#payment-methods" className="mt-2 inline-block text-sm text-accent-400 underline">{text.manage}</Link>
      </fieldset>
      <HolderNameDialog
        method={askedMethod ? {
          id: askedMethod.id, label: payoutLabel(messages.paymentMethods, text.internationalBank, askedMethod), destination: destinationOf(askedMethod),
          missing: { holder: !askedMethod.accountHolder, address: bankAddressMissing(askedMethod) },
        } : null}
        onClose={closeNameWindow}
      />
      {selected && payout ? (
        <div className="rounded-lg bg-well p-3 text-sm">
          <p className="font-semibold">{payout}</p>
          <p className="break-all">{[payoutLabel(messages.paymentMethods, text.internationalBank, selected), destinationOf(selected)].join(" · ")}</p>
          <label className="mt-3 flex items-start gap-2">
            <input key={`${payout}-${selected.id}`} type="checkbox" name="destinationConfirmed" required className="mt-1"
              aria-invalid={Boolean(errors.destinationConfirmed)} />
            {messages.withdrawals.confirmDestination}
          </label>
        </div>
      ) : null}
      {errors.destinationConfirmed ? <p role="alert" className="text-sm text-loss">{errors.destinationConfirmed}</p> : null}
    </>
  );
}
