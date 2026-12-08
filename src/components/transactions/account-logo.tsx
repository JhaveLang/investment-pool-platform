import Image from "next/image";
import { CoinLogo, hasCoinLogo } from "@/components/ui/coin-logo";
import { Icon } from "@/components/ui/icon";
import type { DepositAccount } from "@/lib/deposit-accounts";
import { cn } from "@/lib/cn";

/**
 * A deposit account's logo in a tile: the coin's official logo for a wallet, the bank's uploaded logo for a bank
 * account, otherwise a bank or wallet icon. `className` sets the tile (e.g. "size-10").
 */
export function AccountLogo({ account, className, muted = false }: { account: Pick<DepositAccount, "kind" | "asset" | "logo">; className?: string; muted?: boolean }) {
  if (account.kind === "wallet" && hasCoinLogo(account.asset)) {
    return <span className={cn("grid shrink-0 place-items-center", className)}><CoinLogo asset={account.asset} className="size-[80%]" /></span>;
  }
  if (account.kind === "bank" && account.logo) {
    return (
      <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-lg bg-white p-1 ring-1 ring-line", className)}>
        <Image src={account.logo} alt="" width={40} height={40} unoptimized className="size-full object-contain" />
      </span>
    );
  }
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-lg", muted ? "bg-overlay text-subtle" : "bg-accent-400/10 text-accent-400", className)}>
      <Icon name={account.kind === "bank" ? "bank" : "wallet"} className="size-[50%]" />
    </span>
  );
}
