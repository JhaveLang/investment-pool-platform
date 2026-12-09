import Link from "@/components/ui/navigation-link";
import { Icon } from "@/components/ui/icon";
import { getI18n } from "@/i18n/server";
import { segmentStyles } from "@/components/ui/segmented";
import { cn } from "@/lib/cn";
import type { AccountOverview } from "@/server/queries/investor";

/** Money movement tabs share the same current and available balances. */
export async function MoveMoneyHeader({
  active,
  overview,
}: {
  active: "deposit" | "withdraw" | "transfer" | "savings";
  overview: Pick<AccountOverview, "balanceCents" | "availableCents">;
}) {
  const { messages, format } = await getI18n();
  const tabs = [
    { key: "deposit", href: "/deposit", label: messages.deposits.switchLabel, icon: "arrowDownLeft" },
    { key: "withdraw", href: "/withdraw", label: messages.withdrawals.switchLabel, icon: "arrowUpRight" },
    { key: "transfer", href: "/transfer", label: messages.transfers.tab, icon: "swap" },
    { key: "savings", href: "/savings-plan", label: messages.savings.tab, icon: "clock" },
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">{tabs.find(tab => tab.key === active)?.label}</h1>
      <nav aria-label={messages.nav.moveMoney} className="grid grid-cols-2 gap-1 sm:grid-cols-4 lg:max-w-2xl">
        {tabs.map((tab) => {
          const isActive = tab.key === active;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(segmentStyles(isActive, "lg"), "min-w-0 gap-1 px-1 sm:gap-2 sm:px-3")}
            >
              <Icon name={tab.icon} className="hidden size-5 sm:block" />
              <span className="truncate">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
      <section className="flex items-stretch justify-between gap-4 rounded-xl bg-raised p-4 sm:p-5">
        <div className="min-w-0">
          <p className="label-caps text-muted">{messages.dashboard.balance}</p>
          <p className="amount mt-1 font-display text-[clamp(1.375rem,6vw,2rem)] leading-tight font-bold text-fg">
            {format.currency(overview.balanceCents)}
          </p>
        </div>
        <div className="min-w-0 border-l border-overlay pl-4 text-right">
          <p className="label-caps text-muted">{messages.dashboard.available}</p>
          <p className="amount mt-1 flex items-center justify-end gap-1.5 font-display text-[clamp(1.125rem,5vw,1.5rem)] leading-tight font-bold text-accent-400">
            <span aria-hidden className="size-2 rounded-full bg-accent-400" />
            {format.currency(overview.availableCents)}
          </p>
        </div>
      </section>
    </div>
  );
}
