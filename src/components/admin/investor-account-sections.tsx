import { SavedMethodLine } from "@/components/account/payment-methods-card";
import { PublishedStatements } from "@/components/account/published-statements";
import { randomUUID } from "node:crypto";
import { ActivityLogTable } from "@/components/admin/activity-log-table";
import { RecordDepositForm } from "@/components/admin/record-deposit-form";
import { recordDepositAction } from "@/actions/admin";
import { PartnerList } from "@/components/admin/referral-directory";
import { StatementAmount, StatementClosingAmount, StatementMovements } from "@/components/admin/statement-cells";
import { StatementExport } from "@/components/admin/statement-export";
import { DepositHistory, WithdrawalHistory } from "@/components/transactions/request-history";
import { TransactionTable } from "@/components/transactions/transaction-table";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { StatCard } from "@/components/ui/stat-card";
import { Table, TableBody, TableCell, TableHeaderCell } from "@/components/ui/table";
import { getI18n } from "@/i18n/server";
import { monthOf, todayIsoDate } from "@/lib/calendar";
import { buildStatements, firstStatementMonth } from "@/lib/statements";
import { countAccountRequests, listAuditLogs, type InvestorDetail } from "@/server/queries/admin";
import { getAccountOverview, listRecentDeposits, listRecentWithdrawals } from "@/server/queries/investor";
import { listReferredClients } from "@/server/queries/investor-options";
import { listLedgerEntries } from "@/server/queries/ledger";
import { loadStatementData } from "@/server/queries/statements";
import { listPaymentMethods } from "@/server/services/payment-methods";
import { listDepositAccounts } from "@/server/queries/deposit-accounts";
import { formatIsoDate } from "@/lib/format";

/** Deposits and withdrawals show the newest entries; the ledger and the activity log page through everything. */
const SECTION_LIMIT = 50;

/** Where the ledger's and the activity log's pagers lead: the full investor page, or the list with the investor window open. */
export type InvestorSectionsPager = {
  basePath: string;
  /** Parameters every pager link keeps (e.g. the list's filters and the open window). */
  query: Record<string, string | undefined>;
  ledgerParam: string;
  activityParam: string;
};

/**
 * Everything about one investor's account for the admin: key figures, statements, the monthly statement table,
 * requests, the ledger and the investor's own activity log. Shown on the investor page and in the list's investor
 * window ("Konto"); the window leaves out the partners, which have a tab of their own there.
 */
export async function InvestorAccountSections({ investor, ledgerPage, activityPage, pager, showPartners = true }: {
  investor: InvestorDetail;
  ledgerPage: number;
  activityPage: number;
  pager: InvestorSectionsPager;
  showPartners?: boolean;
}) {
  const { messages, format } = await getI18n();
  const text = messages.admin.investorView;
  const today = todayIsoDate();
  const [overview, statementData, deposits, withdrawals, requestCounts, ledger, activity, partners, poolAccounts] = await Promise.all([
    getAccountOverview(investor.id),
    loadStatementData([investor.accountId], today),
    listRecentDeposits(investor.id, SECTION_LIMIT),
    listRecentWithdrawals(investor.id, SECTION_LIMIT),
    countAccountRequests(investor.accountId),
    listLedgerEntries({ accountId: investor.accountId, page: ledgerPage }),
    // Only what the investor did; the admin's decisions show in the request tables and the pool-wide log.
    listAuditLogs({ actorUserId: investor.id, page: activityPage }),
    showPartners ? listReferredClients(investor.accountId) : Promise.resolve(null),
    listDepositAccounts({ activeOnly: true }),
  ]);
  const data = statementData.get(investor.accountId) ?? { entries: [], movements: [] };
  const firstMonth = firstStatementMonth(data.entries, data.movements);
  const statements = firstMonth ? buildStatements(data.entries, data.movements, firstMonth, monthOf(today)) : [];
  const newestOf = (shown: number, total: number) => (total > shown ? text.newestOf(shown, total) : undefined);

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <section className="grid grid-cols-2 gap-3 lg:gap-4 xl:grid-cols-4">
        <StatCard label={messages.dashboard.balance} value={format.currency(overview.balanceCents)}>
          <p className="text-xs text-muted">
            {messages.columns.registeredAt}: {format.date(investor.createdAt)}
          </p>
        </StatCard>
        <StatCard label={messages.dashboard.available} value={format.currency(overview.availableCents)}>
          {overview.reservedCents > 0 ? (
            <p className="text-xs text-muted">
              {messages.dashboard.reservedPayouts(format.currency(overview.reservedCents))}
            </p>
          ) : null}
        </StatCard>
        <StatCard label={messages.dashboard.locked} value={format.currency(overview.lockedCents)}>
          {overview.pendingDepositCents > 0 ? (
            <p className="text-xs text-muted">
              {messages.dashboard.pendingDeposits(format.currency(overview.pendingDepositCents))}
            </p>
          ) : null}
        </StatCard>
        <StatCard label={text.totalReturns} value={format.signedCurrency(overview.totalReturnsCents)}>
          <p className="text-xs text-muted">
            {messages.columns.lastLoginAt}:{" "}
            {investor.lastLoginAt ? format.dateTime(investor.lastLoginAt) : messages.common.emptyValue}
          </p>
        </StatCard>
      </section>

      {partners ? (
        <Card>
          <CardHeader title={messages.investorOptions.partners} icon="users" />
          <CardContent>
            <PartnerList clients={partners} emptyText={messages.investorOptions.noDirectClients} />
          </CardContent>
        </Card>
      ) : null}

      <SavedPaymentMethodsCard accountId={investor.accountId} />

      <PublishedStatements accountId={investor.accountId} />

      <Card className="min-w-0">
        <CardHeader
          title={text.statementTitle}
          description={text.statementSubtitle}
          icon="list"
          action={
            statements.length > 0 ? (
              <StatementExport
                action={`/api/admin/investors/${investor.id}/statement`}
                title={messages.admin.investorExport.titleOne(investor.fullName)}
                description={messages.admin.investorExport.descriptionOne}
                months={statements.map((statement) => statement.month)}
                defaultFrom={statements[statements.length - 1].month}
                defaultTo={statements[0].month}
              />
            ) : null
          }
        />
        {statements.length === 0 ? (
          <EmptyState title={text.statementEmpty} />
        ) : (
          <Table>
            <thead>
              <tr>
                <TableHeaderCell>{messages.columns.month}</TableHeaderCell>
                <TableHeaderCell className="text-right">{text.investment}</TableHeaderCell>
                <TableHeaderCell className="text-right">{text.return}</TableHeaderCell>
                <TableHeaderCell>{text.misc}</TableHeaderCell>
                <TableHeaderCell className="text-right">{messages.admin.investorMonth.closingBalance}</TableHeaderCell>
              </tr>
            </thead>
            <TableBody>
              {statements.map((statement) => (
                <tr key={statement.month}>
                  <TableCell className="font-medium whitespace-nowrap text-fg">
                    {format.month(statement.month)}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap text-fg">
                    <StatementAmount cents={statement.openingCents} />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <StatementAmount cents={statement.returnCents} signed />
                  </TableCell>
                  <TableCell>
                    <StatementMovements
                      movements={statement.movements}
                      investorName={investor.fullName}
                      periodLabel={format.month(statement.month)}
                    />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <StatementClosingAmount statement={statement} />
                  </TableCell>
                </tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Full width each: the request tables have many columns and cut off amounts side by side. */}
      <div className="grid gap-4 lg:gap-6">
        <Card className="min-w-0">
          <CardHeader
            title={text.depositsTitle}
            description={newestOf(deposits.length, requestCounts.deposits)}
            icon="arrowDownLeft"
          />
          {investor.deactivatedAt === null ? (
            <details className="border-b border-line px-5 pb-5 sm:px-6">
              <summary className="cursor-pointer text-sm font-semibold text-accent-400">{messages.admin.recordDeposit.open}</summary>
              <p className="mt-2 mb-4 text-sm text-muted">{messages.admin.recordDeposit.description}</p>
              <RecordDepositForm
                action={recordDepositAction.bind(null, investor.id)}
                accounts={poolAccounts.map(({ id, kind, label, asset }) => ({ id, kind, label, asset }))}
                minDate={formatIsoDate(investor.createdAt)}
                today={today}
                idempotencyKey={randomUUID()}
              />
            </details>
          ) : null}
          <DepositHistory deposits={deposits} emptyText={text.depositsEmpty} />
        </Card>
        <Card className="min-w-0">
          <CardHeader
            title={text.withdrawalsTitle}
            description={newestOf(withdrawals.length, requestCounts.withdrawals)}
            icon="arrowUpRight"
          />
          <WithdrawalHistory withdrawals={withdrawals} emptyText={text.withdrawalsEmpty} />
        </Card>
      </div>

      <Card id="ledger" className="min-w-0 scroll-mt-20">
        <CardHeader title={text.ledgerTitle} icon="receipt" />
        {ledger.rows.length === 0 ? (
          <EmptyState title={messages.transactions.empty} />
        ) : (
          <>
            <TransactionTable entries={ledger.rows} />
            <Pagination
              result={ledger}
              basePath={pager.basePath}
              query={{ ...pager.query, [pager.activityParam]: activityPage > 1 ? String(activityPage) : undefined }}
              param={pager.ledgerParam}
              fragment="ledger"
            />
          </>
        )}
      </Card>

      <Card id="activity" className="min-w-0 scroll-mt-20">
        <CardHeader title={text.activityTitle} description={text.activitySubtitle} icon="activity" />
        {activity.rows.length === 0 ? (
          <EmptyState title={text.activityEmpty} />
        ) : (
          <>
            <ActivityLogTable entries={activity.rows} showActor={false} />
            <Pagination
              result={activity}
              basePath={pager.basePath}
              query={{ ...pager.query, [pager.ledgerParam]: ledgerPage > 1 ? String(ledgerPage) : undefined }}
              param={pager.activityParam}
              fragment="activity"
            />
          </>
        )}
      </Card>
    </div>
  );
}

/** Read-only list of the investor's saved payout methods; investors add and remove them on their profile. */
async function SavedPaymentMethodsCard({ accountId }: { accountId: string }) {
  const [{ messages }, methods] = await Promise.all([getI18n(), listPaymentMethods(accountId)]);
  return (
    <Card>
      <CardHeader title={messages.savedMethods.title} icon="wallet" />
      <CardContent>
        {methods.length === 0 ? <p className="text-sm text-muted">{messages.savedMethods.adminEmpty}</p> : (
          <ul className="divide-y divide-line">
            {methods.map(method => <li key={method.id} className="py-2"><SavedMethodLine method={method} names={messages.paymentMethods} internationalName={messages.savedMethods.internationalBank} /></li>)}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
