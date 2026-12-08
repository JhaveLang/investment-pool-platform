import Link from "@/components/ui/navigation-link";
import { setInvestorStatusAction } from "@/actions/account";
import { InvestorDetailsRow } from "./investor-row";
import { buttonStyles } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { Table, TableBody, TableCell, TableHeaderCell } from "@/components/ui/table";
import { getI18n } from "@/i18n/server";
import { statementPeriodLabel, type StatementPeriod } from "@/lib/statement-period";
import type { KontenRow } from "@/lib/konten-figures";
import type { StatementFigures } from "@/lib/statements";
import type { InvestorRow } from "@/server/queries/admin";
import { EditableInvestorCode } from "./investor-code-editor";
import { InvestorStatusButton } from "./investor-status-button";
import { InvestorPartners, type ClientsByReferrer } from "./referral-directory";
import { KontenMovements, StatementAmount, StatementClosingAmount, StatementMovements } from "./statement-cells";

// When the table is wider than the screen it scrolls sideways; the actions stay pinned to the right edge so they are
// always in reach (where everything fits, pinning changes nothing).
const pinnedActions = "sticky right-0 shadow-[-12px_0_12px_-12px_rgba(29,22,33,0.16)]";

type InvestorTableProps = {
  investors: InvestorRow[];
  clientsByReferrer: ClientsByReferrer;
  /** The date range for the displayed statement figures. */
  period: StatementPeriod;
  /** Statement figures per account id. */
  statements: Record<string, StatementFigures>;
  /** Figures from the former Konten page for this month, per account id; they replace the booked figures in the row. */
  konten?: Record<string, KontenRow>;
};

/**
 * The investor list with the selected period’s figures, and view / edit / deactivate actions per row. A click on an
 * investor ID edits it in place; render it inside an `InvestorCodeEditor`.
 */
export async function InvestorTable({ investors, clientsByReferrer, period, statements, konten = {} }: InvestorTableProps) {
  const { messages, format } = await getI18n();
  const columns = messages.columns;
  const monthText = messages.admin.investorMonth;
  const actions = messages.admin.investorActions;
  const exportText = messages.admin.investorExport;
  const label = statementPeriodLabel(period, format);

  if (investors.length === 0) {
    return <EmptyState title={messages.admin.investorsEmpty} />;
  }
  return (
    <Table>
      <thead>
        <tr>
          <TableHeaderCell>{columns.investorId}</TableHeaderCell>
          <TableHeaderCell>{columns.investor}</TableHeaderCell>
          <TableHeaderCell className="text-right">{columns.balance}</TableHeaderCell>
          <TableHeaderCell className="text-right">{messages.admin.statementPeriod.openingOn(format.calendarDate(period.from))}</TableHeaderCell>
          <TableHeaderCell className="text-right">{monthText.returnFor(label)}</TableHeaderCell>
          <TableHeaderCell>{monthText.miscFor(label)}</TableHeaderCell>
          <TableHeaderCell className="text-right">{monthText.closingBalance}</TableHeaderCell>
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
              id={investor.id}
              investorCode={investor.investorCode}
              fullName={investor.fullName}
              email={investor.email}
              loginReady={investor.loginReady}
              inactive={investor.deactivatedAt !== null}
              codeEditor={
                <EditableInvestorCode
                  userId={investor.id}
                  code={investor.investorCode}
                  investorName={investor.fullName}
                />
              }
            >
              <TableCell className="amount text-right font-medium whitespace-nowrap text-fg">
                {format.currency(investor.balanceCents)}
              </TableCell>
              {published ? (
                <>
                  <TableCell className="text-right whitespace-nowrap text-fg">
                    <StatementAmount cents={published.openingCents} />
                    <span className="block text-xs text-subtle" title={monthText.kontenTitle}>{monthText.kontenSource}</span>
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
                  <InvestorPartners
                    investorName={investor.fullName}
                    investorCode={investor.investorCode}
                    clients={clientsByReferrer.get(investor.accountId) ?? []}
                  />
                  <Link prefetch={false}
                    href={`/admin/investors/${investor.id}`}
                    aria-label={actions.viewInvestor(investor.fullName)}
                    title={actions.view}
                    className={buttonStyles({ size: "iconSm" })}
                  >
                    <Icon name="eye" className="size-4" />
                  </Link>
                  <Link prefetch={false}
                    href={`/admin/investors/${investor.id}/edit`}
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
