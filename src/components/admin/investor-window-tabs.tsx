import { PartnerBrowser } from "@/components/admin/partner-browser";
import { InvestorReferralCard } from "@/components/admin/investor-profile-sections";
import { KontenMovementsInline, StatementAmount, StatementClosingAmount, StatementMovementsInline } from "@/components/admin/statement-cells";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import type { KontenRow } from "@/lib/konten-figures";
import { countPartners, type PartnerTreeNode } from "@/lib/partner-network";
import type { StatementFigures } from "@/lib/statements";
import type { InvestorDetail } from "@/server/queries/admin";

/**
 * "Sonstiges" in the investor window: the month chosen in the list with its four figures (as in the list's row) and
 * all of the month's movements, from the Konten page for the months it published.
 */
export async function InvestorMonthTab({ periodLabel, openingHeader, closingHeader, statement, published }: {
  periodLabel: string;
  openingHeader: string;
  closingHeader: string;
  statement?: StatementFigures;
  published?: KontenRow;
}) {
  const { messages } = await getI18n();
  const text = messages.admin.investorModal;
  const monthText = messages.admin.investorMonth;
  const figures: [string, React.ReactNode][] = published
    ? [
        [openingHeader, <StatementAmount key="o" cents={published.openingCents} />],
        [monthText.returnFor(periodLabel), <StatementAmount key="r" cents={published.returnCents} signed />],
        [monthText.miscFor(periodLabel), <StatementAmount key="m" cents={published.otherCents} signed />],
        [closingHeader, <StatementAmount key="c" cents={published.closingCents} />],
      ]
    : [
        [openingHeader, <StatementAmount key="o" cents={statement?.openingCents ?? null} />],
        [monthText.returnFor(periodLabel), <StatementAmount key="r" cents={statement?.returnCents ?? null} signed />],
        [monthText.miscFor(periodLabel), <StatementAmount key="m" cents={statement ? statement.movements.reduce((total, movement) => total + (movement.booked ? movement.amountCents : 0), 0) : null} signed />],
        [closingHeader, <StatementClosingAmount key="c" statement={statement} />],
      ];
  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <Card>
        <CardHeader title={text.monthTitle(periodLabel)} description={text.monthNote} icon="clock" />
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
            {figures.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-0.5 font-display text-xl font-bold whitespace-nowrap">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader title={monthText.miscTitle(periodLabel)} icon="swap" />
        <CardContent>
          {published ? <KontenMovementsInline row={published} /> : <StatementMovementsInline movements={statement?.movements ?? []} emptyText={text.noMovements} />}
        </CardContent>
      </Card>
    </div>
  );
}

/** "Partner" in the investor window: who earns the commission on this investor, and the partners they brought in. */
export async function InvestorPartnerTab({ investor, tree }: { investor: InvestorDetail; tree: PartnerTreeNode[] }) {
  const { messages } = await getI18n();
  const text = messages.investorOptions;
  const network = countPartners(tree);
  const description = network > tree.length ? `${text.partnerCount(tree.length)} · ${text.networkSize(network)}` : text.partnerCount(tree.length);
  return (
    <div className="grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] xl:items-start">
      <InvestorReferralCard investor={investor} />
      <Card className="min-w-0">
        <CardHeader title={text.partnersFor(`${investor.fullName} (${investor.investorCode})`)} description={description} icon="users" />
        <CardContent>
          <PartnerBrowser tree={tree} emptyText={text.noDirectClients} investorName={investor.fullName} />
        </CardContent>
      </Card>
    </div>
  );
}
