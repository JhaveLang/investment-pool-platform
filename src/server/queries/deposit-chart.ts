import "server-only";
import { coinSymbol, priceChart, type DepositChart } from "@/lib/crypto-value";
import { getCryptoMarkets } from "@/server/services/crypto-prices";

/** The price chart for a crypto deposit's confirmation; null for bank deposits, unknown coins or without prices. */
export async function loadDepositChart(deposit: { method: string; asset: string | null; createdAt: Date }): Promise<DepositChart | null> {
  const coin = deposit.method === "bank_transfer" ? null : coinSymbol(deposit.asset);
  if (!coin || !deposit.asset) return null;
  const markets = await getCryptoMarkets();
  const market = markets?.coins[coin];
  if (!markets || !market) return null;
  const chart = priceChart(market, deposit.createdAt.getTime(), markets.at.getTime());
  if (!chart) return null;
  return {
    coin,
    asset: deposit.asset,
    points: chart.points,
    requestedAt: deposit.createdAt.getTime(),
    requestPrice: chart.requestPrice,
    initial: { price: market.price, at: markets.at.getTime(), source: market.source },
  };
}
