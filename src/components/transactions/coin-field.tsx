"use client";

import { useState } from "react";
import { SITE } from "@/config/site";
import { Select } from "@/components/ui/select";
import { labelStyles } from "@/components/ui/form-field";
import { useMessages } from "@/i18n/client";
import { coinLabel, DEPOSIT_COINS, PAYOUT_COINS } from "@/lib/payment-rails";

type CoinFieldProps = {
  deposit?: boolean;
  value?: string;
  error?: string;
  onOtherChange?: (other: boolean) => void;
  onCoinChange?: (coin: string) => void;
};

export function CoinField({ deposit, value, error, onOtherChange, onCoinChange }: CoinFieldProps) {
  const text = useMessages().investorOptions;
  const [coin, setCoin] = useState(value || "");
  return <div>
    <label htmlFor="payment-asset" className={labelStyles}>{text.asset}</label>
    <Select id="payment-asset" name="asset" value={coin} required aria-invalid={Boolean(error)}
      onChange={event => {
        const next = event.target.value;
        setCoin(next);
        onCoinChange?.(next);
        onOtherChange?.(next === "other");
      }}>
      <option value="" disabled>—</option>
      {(deposit ? DEPOSIT_COINS : PAYOUT_COINS).map(coin => <option key={coin} value={coin}>{coinLabel(coin)}</option>)}
      {deposit && <option value="other">{text.otherChoice}</option>}
    </Select>
    {error && <p className="mt-1.5 text-[13px] text-loss">{error}</p>}
    {deposit && coin === "other" && <a className="mt-2 block text-sm text-accent-400 underline" href={`mailto:${SITE.contactEmail}`}>{text.other}</a>}
  </div>;
}
