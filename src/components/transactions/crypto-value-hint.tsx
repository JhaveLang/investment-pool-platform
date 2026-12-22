import type { ReactNode } from "react";
import { INTL_LOCALES } from "@/i18n/config";
import { getI18n } from "@/i18n/server";
import { coinAmount, coinDigits, coinSymbol } from "@/lib/crypto-value";
import { getCryptoPricesEur } from "@/server/services/crypto-prices";

/**
 * Wraps a crypto payout's euro amount: hovering it shows roughly how many coins that is at the current price. Bank
 * payouts, unknown coins and an unreachable price API show the amount unchanged.
 */
export async function CryptoValueHint({ amountCents, method, asset, children }: {
  amountCents: number; method: string; asset: string | null; children: ReactNode;
}) {
  const coin = method === "bank_transfer" ? null : coinSymbol(asset);
  const quote = coin ? await getCryptoPricesEur() : null;
  const price = coin ? quote?.prices[coin] : undefined;
  if (!coin || !quote || !price) return <>{children}</>;
  const { locale, messages, format } = await getI18n();
  const digits = coinDigits(price);
  const coins = new Intl.NumberFormat(INTL_LOCALES[locale], { maximumFractionDigits: digits, minimumFractionDigits: Math.min(digits, 2) })
    .format(coinAmount(amountCents, price));
  const title = messages.cryptoValue.hint(coins, coin, format.currency(Math.round(price * 100)), format.time(quote.at));
  return (
    <span title={title} aria-label={title} className="cursor-help underline decoration-current/40 decoration-dotted underline-offset-4">
      {children}
    </span>
  );
}
