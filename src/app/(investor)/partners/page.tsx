import Link from "@/components/ui/navigation-link";
import { Card } from "@/components/ui/card";
import { ReferralInvite } from "@/components/partners/referral-invite";
import { RemovePartnerButton } from "@/components/partners/remove-partner-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { segmentGroupStyles, segmentStyles } from "@/components/ui/segmented";
import { StatCard, StatGroup } from "@/components/ui/stat-card";
import { getI18n, pageMetadata } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/initials";
import { firstParam } from "@/lib/pagination";
import { buildPartnerMonth, commissionMonths, partnerDisplayName, type PartnerMonthRow } from "@/lib/partner-network";
import { requireInvestor } from "@/server/auth/guards";
import { getAccountBalance } from "@/server/queries/investor";
import { listAccountNames, listClientCommissions, listMonthlyReturnsOf, listOwnPartners } from "@/server/queries/partners";

export const generateMetadata = pageMetadata((messages) => messages.partners.title);

/**
 * The investor's partners (the people they brought in), like the owner's monthly partner statement: each partner's
 * name, their booked return and the commission earned on them, month by month. No balances, IDs or emails of others.
 */
export default async function PartnersPage({ searchParams }: PageProps<"/partners">) {
  const user = await requireInvestor();
  const { messages, format } = await getI18n();
  const text = messages.partners;
  const { accountId } = await getAccountBalance(user.id);
  const [partners, commissions] = await Promise.all([listOwnPartners(accountId), listClientCommissions([accountId])]);

  const months = commissionMonths(commissions);
  const requested = firstParam((await searchParams).month);
  const month = months.find((candidate) => candidate === requested) ?? months[0] ?? null;
  const current = new Set(partners.map((partner) => partner.accountId));
  const formerIds = [...new Set(commissions.map((row) => row.clientAccountId).filter((id) => !current.has(id)))];
  const [returns, formerNames] = await Promise.all([
    listMonthlyReturnsOf([...current, ...formerIds]),
    listAccountNames(formerIds),
  ]);

  const rows: PartnerMonthRow[] = month
    ? buildPartnerMonth({ accountId, month, partners, commissions, returns, formerNames })
    : partners.map((partner) => ({
      clientAccountId: partner.accountId, name: partnerDisplayName(partner.name), isSelf: partner.accountId === accountId,
      returnCents: null, commissionCents: null,
    }));
  const monthCents = commissions.filter((row) => row.month === month).reduce((sum, row) => sum + row.cents, 0);
  const totalCents = commissions.reduce((sum, row) => sum + row.cents, 0);
  const otherPartners = partners.filter((partner) => partner.accountId !== accountId).length;
  const ownFixedCents = partners.find((partner) => partner.accountId === accountId)?.fixedCommissionCents ?? null;
  const monthLabel = month ? format.month(month) : null;
  const carriedOver = month !== null && rows.length > 0 && rows.every((row) => row.returnCents === null);
  const code = user.investorCode;

  // Nothing yet (no partners, no commission): the page opens with the invitation and how it works.
  if (partners.length === 0 && months.length === 0 && code) {
    return (
      <div className="flex flex-col gap-4 lg:gap-6">
        <ReferralInvite code={code} opening />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <section className="ambient-glow flex flex-col gap-4 rounded-xl bg-raised p-4 shadow-xl sm:p-5">
        <h1 className="label-caps flex items-center gap-1.5 text-muted">
          <Icon name="users" className="size-[18px] text-accent-400" />
          {text.title}
        </h1>
        <div>
          <p className="label-caps text-muted">{text.commissionTotal}</p>
          <p className="mt-1 font-display text-[32px] leading-10 font-bold tracking-tight text-fg">{format.currency(totalCents)}</p>
          <p className="mt-1 max-w-xl text-[13px] text-muted">{text.subtitle}</p>
        </div>
      </section>

      <StatGroup className="grid-cols-2">
        <StatCard label={text.partnerCount} value={String(otherPartners)} />
        <StatCard label={text.commissionMonth(monthLabel ?? "–")} value={format.currency(monthCents)} />
      </StatGroup>

      {months.length > 1 ? (
        <nav aria-label={text.monthsLabel} className={segmentGroupStyles}>
          {months.map((candidate) => (
            <Link
              key={candidate}
              href={candidate === months[0] ? "/partners" : `/partners?month=${candidate}`}
              aria-current={candidate === month ? "true" : undefined}
              className={segmentStyles(candidate === month)}
            >
              {format.month(candidate)}
            </Link>
          ))}
        </nav>
      ) : null}

      <Card className="p-4 sm:p-5">
        <h2 className="font-display text-base font-semibold text-fg">{monthLabel ? text.listTitle(monthLabel) : text.listTitleNoMonth}</h2>
        {rows.length === 0 ? (
          <EmptyState title={text.emptyTitle} description={text.emptyDescription} />
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {rows.map((row) => {
              const former = !row.isSelf && !current.has(row.clientAccountId);
              const label = row.name ?? text.unnamed;
              return (
                <li key={row.clientAccountId} className="flex items-center gap-3 py-3">
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-400/10 text-xs font-bold text-accent-400">
                    {row.name ? initials(row.name) : "–"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fg">{label}</p>
                    <p className="flex flex-wrap gap-x-2 text-xs text-muted">
                      {row.isSelf ? <span>{text.ownInvestment}</span> : null}
                      {former ? <span>{text.formerPartner}</span> : null}
                      {row.returnCents !== null ? <span>{text.returnLabel(format.currency(row.returnCents))}</span> : null}
                    </p>
                  </div>
                  <p className={cn("amount shrink-0 text-right text-sm font-semibold", row.commissionCents ? "text-gain" : "text-subtle")}>
                    {row.commissionCents ? format.currency(row.commissionCents) : text.noCommission}
                  </p>
                  {/* Only current partners; the own investment's commission is agreed with the team. */}
                  {!row.isSelf && current.has(row.clientAccountId) ? <RemovePartnerButton clientAccountId={row.clientAccountId} name={label} /> : null}
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 flex flex-col gap-1.5 border-t border-line pt-4 text-xs text-muted">
          {carriedOver && monthLabel ? <p>{text.carriedOver(monthLabel)}</p> : null}
          {ownFixedCents !== null ? <p>{text.fixedOwn(format.currency(ownFixedCents))}</p> : null}
          <p>{text.rule}</p>
          <p>{text.privacy}</p>
        </div>
      </Card>
      {code ? <ReferralInvite code={code} opening={false} /> : null}
    </div>
  );
}
