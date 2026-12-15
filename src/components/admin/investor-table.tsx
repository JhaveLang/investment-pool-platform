import Link from "@/components/ui/navigation-link";
import { setInvestorStatusAction } from "@/actions/account";
import { InvestorDetailsRow } from "./investor-row";
import { buttonStyles } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { Table, TableBody, TableCell, TableHeaderCell } from "@/components/ui/table";
import { getI18n } from "@/i18n/server";
import { addDays } from "@/lib/calendar";
import { statementPeriodLabel, type StatementPeriod } from "@/lib/statement-period";
import { investorListHref } from "@/lib/investor-window";
import type { KontenRow } from "@/lib/konten-figures";
import type { StatementFigures } from "@/lib/statements";
import type { InvestorRow } from "@/server/queries/admin";
import { EditableInvestorCode } from "./investor-code-editor";
import { InvestorStatusButton } from "./investor-status-button";
import { KontenMovements, StatementAmount, StatementClosingAmount, StatementMovements } from "./statement-cells";

// When the table is wider than the screen it scrolls sideways; the actions stay pinned to the right edge so they are
// always in reach (where everything fits, pinning changes nothing). `w-px` keeps the column as narrow as its buttons,
// so spare width goes to the figures instead of an empty strip after the last button.
const pinnedActions = "sticky right-0 w-px shadow-[-12px_0_12px_-12px_rgba(29,22,33,0.16)]";

type InvestorTableProps = {
  investors: InvestorRow[];
  /** The date range for the displayed statement figures. */
  period: StatementPeriod;
  /** Statement figures per account id. */
  statements: Record<string, StatementFigures>;
  /** Figures from the former Konten page for this month, per account id; they replace the booked figures in the row. */
  konten?: Record<string, KontenRow>;
  /** The list's filters, kept when a row opens the investor window. */
  listQuery: Record<string, string | undefined>;
};

/**
 * The investor list with the selected period’s figures, and view / edit / deactivate actions per row. A click on an
 * investor ID edits it in place; render it inside an `InvestorCodeEditor`.
 */
export async function InvestorTable({ investors, period, statements, konten = {}, listQuery }: InvestorTableProps) {
  const { messages, format } = await getI18n();
  const columns = messages.columns;
  const monthText = messages.admin.investorMonth;
  const actions = messages.admin.investorActions;
  const partnerText = messages.investorOptions;
  const exportText = messages.admin.investorExport;
  const label = statementPeriodLabel(period, format);
  // The balance columns are named by their day: the month's first ("1. November") and the next month's first
  // ("1. Dezember"), or today ("Stand 10. Dezember") while the month is still running.
  const dayAfter = addDays(period.to, 1);
  const closingHeader = dayAfter.endsWith("-01") ? format.dayMonthName(dayAfter) : monthText.balanceAsOf(format.dayMonthName(period.to));

  if (investors.length === 0) {
    return <EmptyState title={messages.admin.investorsEmpty} />;
  }
  return (
    <Table>
      <thead>
        <tr>
          <TableHeaderCell>{columns.investorId}</TableHeaderCell>
          <TableHeaderCell>{columns.investor}</TableHeaderCell>
          <TableHeaderCell className="text-right">{format.dayMonthName(period.from)}</TableHeaderCell>
          <TableHeaderCell className="text-right">{monthText.returnFor(label)}</TableHeaderCell>
          <TableHeaderCell>{monthText.miscFor(label)}</TableHeaderCell>
          <TableHeaderCell className="text-right">{closingHeader}</TableHeaderCell>
          <TableHeaderCell className={pinnedActions}>{columns.actions}</TableHeaderCell>
        </tr>
      </thead>
      <TableBody>
        {investors.map((investor) => {
          const statement = statements[investor.accountId];
          const published = konten[investor.accountId];
          return (
            <InvestorDetailsRow
              key={investor.id}
              fullName={investor.fullName}
              openHref={investorListHref(listQuery, { investorId: investor.id, tab: "zugang" })}
              inactive={investor.deactivatedAt !== null}
              codeEditor={
                <EditableInvestorCode
                  userId={investor.id}
                  code={investor.investorCode}
                  investorName={investor.fullName}
                />
              }
            >
              {published ? (
                <>
                  <TableCell className="text-right whitespace-nowrap text-fg">
                    <StatementAmount cents={published.openingCents} />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <StatementAmount cents={published.returnCents} signed />
                  </TableCell>
                  <TableCell>
                    <KontenMovements row={published} investorName={investor.fullName} periodLabel={label} />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap"><StatementAmount cents={published.closingCents} /></TableCell>
                </>
              ) : (
                <>
                  <TableCell className="text-right whitespace-nowrap text-fg">
                    <StatementAmount cents={statement?.openingCents ?? null} />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <StatementAmount cents={statement?.returnCents ?? null} signed />
                  </TableCell>
                  <TableCell>
                    <StatementMovements
                      movements={statement?.movements ?? []}
                      investorName={investor.fullName}
                      periodLabel={label}
                    />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap"><StatementClosingAmount statement={statement} /></TableCell>
                </>
              )}
              <TableCell className={`${pinnedActions} bg-surface`}>
                <div className="flex items-start gap-2">
                  {/* Partner, view and edit open the investor window on their tab. */}
                  <Link prefetch={false} scroll={false}
                    href={investorListHref(listQuery, { investorId: investor.id, tab: "partner" })}
                    aria-label={partnerText.partnersFor(`${investor.fullName} (${investor.investorCode})`)}
                    className={buttonStyles({ variant: "secondary", size: "sm" })}
                  >
                    {partnerText.partners}
                  </Link>
                  <Link prefetch={false} scroll={false}
                    href={investorListHref(listQuery, { investorId: investor.id, tab: "konto" })}
                    aria-label={actions.viewInvestor(investor.fullName)}
                    title={actions.view}
                    className={buttonStyles({ size: "iconSm" })}
                  >
                    <Icon name="eye" className="size-4" />
                  </Link>
                  <Link prefetch={false} scroll={false}
                    href={investorListHref(listQuery, { investorId: investor.id, tab: "profil" })}
                    aria-label={actions.editInvestor(investor.fullName)}
                    title={actions.edit}
                    className={buttonStyles({ variant: "secondary", size: "iconSm" })}
                  >
                    <Icon name="pencil" className="size-4" />
                  </Link>
                  {/* A plain link: the file is a download, and a Link would prefetch it (and log an export). */}
                  <a
                    href={`/api/admin/investors/${investor.id}/statement`}
                    download
                    aria-label={exportText.rowLabel(investor.fullName)}
                    title={exportText.rowTitle}
                    className={buttonStyles({ variant: "secondary", size: "iconSm" })}
                  >
                    <Icon name="download" className="size-4" />
                  </a>
                  <InvestorStatusButton
                    action={setInvestorStatusAction.bind(null, investor.id)}
                    active={investor.deactivatedAt === null}
                    investorName={investor.fullName}
                  />
                </div>
              </TableCell>
            </InvestorDetailsRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
