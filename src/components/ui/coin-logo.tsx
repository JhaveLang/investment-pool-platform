import Image from "next/image";
import { cn } from "@/lib/cn";

/**
 * Official coin logos (public/logos/crypto, from cryptocurrency-icons, CC0). A token that exists on several networks
 * also shows the network's logo as a small badge, so investors send on the right one.
 */
const COINS: Record<string, { coin: string; network?: string }> = {
  BTC: { coin: "btc" },
  LTC: { coin: "ltc" },
  ETH: { coin: "eth" },
  XMR: { coin: "xmr" },
  "USDT BEP20": { coin: "usdt", network: "bnb" },
  "USDT ERC20": { coin: "usdt", network: "eth" },
  "USDC BEP20": { coin: "usdc", network: "bnb" },
  "USDC Polygon": { coin: "usdc", network: "matic" },
};

export function hasCoinLogo(asset: string | null | undefined): asset is string {
  return Boolean(asset && COINS[asset]);
}

/** The coin's logo at the size of `className` (e.g. "size-10"); nothing for an unknown coin. */
export function CoinLogo({ asset, className }: { asset: string; className?: string }) {
  const entry = COINS[asset];
  if (!entry) return null;
  return (
    <span className={cn("relative inline-block shrink-0", className)}>
      <Image src={`/logos/crypto/${entry.coin}.svg`} alt="" width={40} height={40} unoptimized className="size-full" />
      {entry.network ? (
        <Image src={`/logos/crypto/${entry.network}.svg`} alt="" width={18} height={18} unoptimized
          className="absolute -right-0.5 -bottom-0.5 size-[45%] rounded-full ring-2 ring-surface" />
      ) : null}
    </span>
  );
}
