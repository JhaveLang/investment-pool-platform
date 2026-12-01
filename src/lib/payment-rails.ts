export const DEPOSIT_COINS = ["BTC", "LTC", "ETH", "USDT BEP20", "USDT ERC20", "USDC BEP20", "XMR"] as const;
export const PAYOUT_COINS = ["BTC", "LTC", "USDT BEP20", "USDT ERC20", "USDC BEP20", "USDC Polygon"] as const;

export const INVESTMENT_CAP = 8_000_000;
export const WEEKLY_PAYOUT_CAP = 1_000_000;
export const MIN_PAYOUT = 10_000;
export const MONTHLY_SEPA_CAP = 99_000;

export function coinLabel(asset: string) {
  if (asset === "BTC") return "Bitcoin (BTC)";
  if (asset === "LTC") return "Litecoin (LTC)";
  return asset === "XMR" ? "Monero XMR" : asset;
}

export function paymentLabel(label: string, asset?: string | null) {
  return asset ? `${label} · ${coinLabel(asset)}` : label;
}
