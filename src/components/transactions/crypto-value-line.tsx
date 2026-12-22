import { coinSymbol, sinceRequest } from "@/lib/crypto-value";
import { getCryptoMarkets } from "@/server/services/crypto-prices";
import { CryptoValueCard } from "./crypto-value-card";

/**
 * Shown under a crypto deposit's or payout's euro amount: roughly how many coins it is at the current price, with the coin's logo,
 * its price line and change since the payout was requested; the full detail on hover. The page starts with the
 * server's price, then follows it live. Renders nothing for bank payouts, unknown coins or without a price.
 */
export async function CryptoValueLine({ amountCents, method, asset, requestedAt, className, wide = false }: {
  amountCents: number; method: string | null; asset: string | null; requestedAt?: Date; className?: string;
  /** One full-width row (coin on the left, chart and change on the right) instead of a small stacked card. */
  wide?: boolean;
}) {
  const coin = method === "bank_transfer" ? null : coinSymbol(asset);
  if (!coin || !asset) return null;
  const markets = await getCryptoMarkets();
  const market = markets?.coins[coin];
  if (!markets || !market) return null;
  return (
    <CryptoValueCard
      coin={coin}
      asset={asset}
      amountCents={amountCents}
      requestedAt={requestedAt?.getTime()}
      initial={{ price: market.price, at: markets.at.getTime(), source: market.source }}
      sincePrices={requestedAt ? (sinceRequest(market, requestedAt.getTime())?.prices ?? null) : null}
      wide={wide}
      className={className}
    />
  );
}
