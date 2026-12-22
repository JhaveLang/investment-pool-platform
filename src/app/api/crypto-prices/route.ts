import type { NextRequest } from "next/server";
import { coinSymbol, type PricedCoin } from "@/lib/crypto-value";
import { getCurrentUser } from "@/server/auth/session";
import { getCryptoMarkets } from "@/server/services/crypto-prices";

/**
 * GET /api/crypto-prices?coins=BTC,USDC: the current euro price of each coin, for the live coin cards under crypto
 * payouts. Signed-in users only; prices come from the server's short cache, so polling pages never reach the price
 * sources themselves.
 */
export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response(null, { status: 401 });
  const wanted = new Set(
    (request.nextUrl.searchParams.get("coins") ?? "").split(",").slice(0, 10).map(coinSymbol).filter((coin): coin is PricedCoin => coin !== null),
  );
  const markets = await getCryptoMarkets({ withHistory: false });
  const prices: Partial<Record<PricedCoin, { price: number; source: string }>> = {};
  for (const coin of wanted) {
    const market = markets?.coins[coin];
    if (market) prices[coin] = { price: market.price, source: market.source };
  }
  return Response.json({ at: markets?.at.getTime() ?? null, prices }, { headers: { "cache-control": "no-store" } });
}
