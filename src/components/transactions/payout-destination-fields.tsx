"use client";

import { useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { useMessages } from "@/i18n/client";
import type { FieldErrors } from "@/lib/action-state";
import type { PaymentMethod } from "@/lib/fees";
import { formatIban, formatPayoutDestination, normalizeIban } from "@/lib/iban";
import { coinLabel, paymentLabel } from "@/lib/payment-rails";
import type { SavedPayoutDestination } from "@/server/queries/investor";
import { CoinField } from "./coin-field";

type Props = {
  method: PaymentMethod;
  saved: SavedPayoutDestination[];
  values: Record<string, string>;
  errors: FieldErrors;
  payout: string;
};

export function PayoutDestinationFields({ method, saved, values, errors, payout }: Props) {
  const { withdrawals: text, paymentMethods } = useMessages();
  const initial = values.method === method ? values : {};
  const [asset, setAsset] = useState(initial.asset || "");
  const [walletAddress, setWalletAddress] = useState(initial.walletAddress || "");
  const [iban, setIban] = useState(initial.iban || "");
  const [accountHolder, setAccountHolder] = useState(initial.accountHolder || "");
  const bank = method === "bank_transfer";
  const seen = new Set<string>();
  const choices = saved.filter(entry => {
    if (entry.method !== method || (!bank && entry.asset !== asset)) return false;
    const address = bank ? entry.iban : entry.walletAddress;
    if (!address || seen.has(address) || (bank && seen.size >= 2)) return false;
    seen.add(address);
    return true;
  });
  const choice = choices.findIndex(entry => bank
    ? entry.iban === normalizeIban(iban) && (entry.accountHolder ?? "") === accountHolder
    : entry.walletAddress === walletAddress);
  const details = bank ? [accountHolder.trim(), formatIban(iban)] : [coinLabel(asset), walletAddress.trim()];
  const complete = Boolean(payout && details.every(Boolean));

  return <>
    {!bank && <CoinField value={asset} error={errors.asset} onCoinChange={next => {
      setAsset(next);
      setWalletAddress("");
    }} />}
    {choices.length > 0 && <label className="text-sm">{text.savedDestination}
      <Select value={choice} onChange={event => {
        const entry = choices[Number(event.target.value)];
        setIban(entry?.iban ?? "");
        setAccountHolder(entry?.accountHolder ?? "");
        setWalletAddress(entry?.walletAddress ?? "");
      }}>
        <option value={-1}>{text.enterDestination}</option>
        {choices.map((entry, index) =>
          <option key={entry.iban ?? entry.walletAddress} value={index}>{formatPayoutDestination(entry)}</option>)}
      </Select>
    </label>}
    {bank ? <>
      <FormField name="accountHolder" label={text.accountHolder} value={accountHolder} maxLength={120}
        onChange={event => setAccountHolder(event.target.value)} autoComplete="off" required error={errors.accountHolder} />
      <FormField name="iban" label={text.iban} value={iban} onChange={event => setIban(event.target.value)}
        autoComplete="off" spellCheck={false} placeholder={text.ibanPlaceholder} required error={errors.iban} />
    </> : <FormField name="walletAddress" label={[method === "exchange" ? text.exchangeAddress : text.walletAddress, asset && coinLabel(asset)].filter(Boolean).join(" · ")}
      value={walletAddress} onChange={event => setWalletAddress(event.target.value)} disabled={!asset}
      autoComplete="off" spellCheck={false} hint={text.walletNetworkHint} required error={errors.walletAddress} />}
    {complete && <div className="rounded-lg bg-well p-3 text-sm">
      <p className="font-semibold">{payout}</p>
      <p className="break-all">{[paymentLabel(paymentMethods, method), ...details].join(" · ")}</p>
      <label className="mt-3 flex items-start gap-2">
        <input key={JSON.stringify([payout, method, ...details])} type="checkbox" name="destinationConfirmed" required
          className="mt-1" aria-invalid={Boolean(errors.destinationConfirmed)} />
        {text.confirmDestination}
      </label>
    </div>}
    {errors.destinationConfirmed && <p role="alert" className="text-sm text-loss">{errors.destinationConfirmed}</p>}
  </>;
}
