import Form from "next/form";
import Link from "@/components/ui/navigation-link";
import { InvestorCodeEditor, InvestorCodeSaveBar } from "@/components/admin/investor-code-editor";
import { CredentialsDownload } from "@/components/admin/credentials-download";
import { CreateInvestorButton } from "@/components/admin/create-investor-button";
import { InvestorTable } from "@/components/admin/investor-table";
import { InvestorAccountSections } from "@/components/admin/investor-account-sections";
import { InvestorModal } from "@/components/admin/investor-modal";
import { InvestorProfileSections } from "@/components/admin/investor-profile-sections";
import { InvestorAccess } from "@/components/admin/investor-row";
import { InvestorMonthTab, InvestorPartnerTab } from "@/components/admin/investor-window-tabs";
import { Badge } from "@/components/ui/badge";
import { StatementExport } from "@/components/admin/statement-export";
import { StatusFilter } from "@/components/admin/status-filter";
import { AutoSubmitSelect } from "@/components/ui/auto-submit-select";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { inputStyles } from "@/components/ui/form-field";
import { LiveSearchInput } from "@/components/ui/live-search-input";
import { PageHeader } from "@/components/ui/page-header";
import { PendingResults, PendingResultsScope } from "@/components/ui/pending-results";
import { Pagination } from "@/components/ui/pagination";
import { getI18n, pageMetadata } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { addDays, addMonths, todayIsoDate, type IsoMonth } from "@/lib/calendar";
import { firstParam, parseChoiceParam, parsePageParam } from "@/lib/pagination";
import { directoryStatementMonths, statementPeriodLabel } from "@/lib/statement-period";
import { INVESTOR_WINDOW_PARAMS, INVESTOR_WINDOW_TABS, investorListHref } from "@/lib/investor-window";
import { closeWithBookedBalance, kontenFiguresForMonth, kontenNoteItems, type KontenRow } from "@/lib/konten-figures";
import { buildPeriodStatement, type StatementFigures } from "@/lib/statements";
import { requireAdmin } from "@/server/auth/guards";
import { getInvestorDetail, INVESTOR_LIST_FILTERS, listInvestors } from "@/server/queries/admin";
import { buildPartnerTree, commissionTotals } from "@/lib/partner-network";
import { listClientCommissions, listPartnerNetwork } from "@/server/queries/partners";
import { getFirstDepositMonth, loadPublishedMonths, loadStatementData } from "@/server/queries/statements";

const MAX_SEARCH_LENGTH = 100;
const CSV_MONTH_CHOICES = 24;

export const generateMetadata = pageMetadata((messages) => messages.admin.investorsTitle);

/** Available months for CSV exports, newest first. */
function monthChoices(currentMonth: IsoMonth, firstMonth: IsoMonth | null): IsoMonth[] {
  const choices: IsoMonth[] = [];
  const oldest = firstMonth && firstMonth < currentMonth ? firstMonth : currentMonth;
  for (let month = currentMonth; month >= oldest && choices.length < CSV_MONTH_CHOICES; month = addMonths(month, -1)) {
    choices.push(month);
  }
  return choices;
}

export default async function AdminInvestorsPage({ searchParams }: PageProps<"/admin/investors">) {
  await requireAdmin();
  const { messages, format } = await getI18n();
  const text = messages.admin;
  const params = await searchParams;
  const search = firstParam(params.q)?.trim().slice(0, MAX_SEARCH_LENGTH) || undefined;
  // Every investor unless a status is chosen.
  const explicitStatus = firstParam(params.status);
  const status = parseChoiceParam(explicitStatus, INVESTOR_LIST_FILTERS, "all");
  const { months, currentMonth, period } = directoryStatementMonths(todayIsoDate(), firstParam(params.month));
  const month = period.value;
  const monthQuery = month === currentMonth ? undefined : month;
  const upcoming = month > currentMonth;
  const listPage = parsePageParam(params.page);
  // The investor window (`?investor=…&tab=…`): an unknown or malformed id simply shows the list.
  const windowTab = parseChoiceParam(firstParam(params[INVESTOR_WINDOW_PARAMS.tab]), INVESTOR_WINDOW_TABS, "zugang");
  const windowId = firstParam(params[INVESTOR_WINDOW_PARAMS.investor]);
  const [result, firstMonth, network, commissions, windowInvestor] = await Promise.all([
    listInvestors({ status, search, page: listPage }),
    getFirstDepositMonth(),
    // Only the investor window's Partner tab needs the network.
    windowId ? listPartnerNetwork() : Promise.resolve([]),
    windowId ? listClientCommissions() : Promise.resolve([]),
    windowId ? getInvestorDetail(windowId) : Promise.resolve(null),
  ]);
  const listQuery = { q: search, status: explicitStatus ? status : undefined, month: monthQuery, page: listPage > 1 ? String(listPage) : undefined };
  // The rows' figures, and the open window's investor's even when they are on another page of the list.
  const figureAccounts = [...new Set([...result.rows.map((row) => row.accountId), ...(windowInvestor ? [windowInvestor.accountId] : [])])];
  // The window's Partner tab shows only that investor's partners, with their partners underneath.
  const totals = commissionTotals(commissions);
  const statements: Record<string, StatementFigures> = {};
  if (!upcoming) {
    // Month-end returns have a ledger value date on the following day.
    const data = await loadStatementData(figureAccounts, addDays(period.to, 1));
    for (const [accountId, account] of data) {
      statements[accountId] = buildPeriodStatement(account.entries, account.movements, period);
    }
  }
  // For September to November 2026 the figures published before this system stand in for the row, shown like any other month.
  const konten: Record<string, KontenRow> = {};
  for (const [accountId, published] of await loadPublishedMonths(figureAccounts)) {
    const figures = kontenFiguresForMonth(published.months, period.from);
    if (figures && period.from.endsWith("-01")) {
      const items = kontenNoteItems(published.notes, period.from);
      // The last published month closes with the balance booked on the next 1st (the page's column for it is gone).
      konten[accountId] = { ...closeWithBookedBalance(figures, period.from, published.booked, items), notes: published.notes };
    }
  }
  const exportTo = upcoming ? currentMonth : month;
  const choices = monthChoices(currentMonth, firstMonth && firstMonth < exportTo ? firstMonth : exportTo);
  const oldestChoice = choices[choices.length - 1];
  const twoMonthsEarlier = addMonths(exportTo, -2);
  const exportFrom = twoMonthsEarlier < oldestChoice ? oldestChoice : twoMonthsEarlier;
  return (
    <>
      <PageHeader
        title={text.investorsTitle}
        description={text.investorsSubtitle}
        actions={
          <>
            <StatementExport
              action="/api/admin/investors/statements"
              title={text.statementPeriod.exportTitle}
              description={upcoming ? text.investorExport.descriptionAll : text.statementPeriod.exportDescription}
              selectedPeriod={upcoming ? undefined : { value: month, label: format.month(month) }}
              months={choices}
              defaultFrom={exportFrom}
              defaultTo={exportTo}
              hidden={{ status: explicitStatus ? status : undefined, q: search }}
            />
            <Link href="/admin/investors/access" className={buttonStyles({ variant: "secondary" })}>
              <Icon name="send" className="size-4" />
              {messages.invitations.open}
            </Link>
            <CredentialsDownload />
            <CreateInvestorButton initiallyOpen={firstParam(params.new) === "1"} />
          </>
        }
      />
      <InvestorCodeEditor>
        {/* Picking a month or status, searching or paging dims the table under a "Loading" notice until the new list is in. */}
        <PendingResultsScope path="/admin/investors">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex max-w-full flex-wrap items-end gap-3">
            <StatusFilter
              basePath="/admin/investors"
              current={status}
              query={{ q: search, month: monthQuery }}
              options={INVESTOR_LIST_FILTERS.map((filter) => ({
                value: filter,
                label: filter === "all" ? text.statusFilter.all : messages.investorStatus[filter],
              }))}
            />
            <Form action="/admin/investors" prefetch={false} className="border-s border-line-strong ps-2">
              {explicitStatus && <input type="hidden" name="status" value={status} />}
              {search && <input type="hidden" name="q" value={search} />}
              <AutoSubmitSelect key={month} name="month" defaultValue={month} aria-label={text.investorMonth.label} variant="button">
                {months.map((choice) => <option key={choice} value={choice}>{format.month(choice)}</option>)}
              </AutoSubmitSelect>
              <noscript><button type="submit" className={buttonStyles({ size: "sm" })}>{text.searchButton}</button></noscript>
            </Form>
            <InvestorCodeSaveBar />
          </div>
          {/* Results follow as you type (replacing the history entry, keeping the scroll position); Enter searches at once. */}
          <Form action="/admin/investors" prefetch={false} replace scroll={false} role="search" className="flex gap-2">
            {explicitStatus ? <input type="hidden" name="status" value={status} /> : null}
            {monthQuery && <input type="hidden" name="month" value={monthQuery} />}
            <LiveSearchInput
              name="q"
              resultsPath="/admin/investors"
              defaultValue={search}
              aria-label={text.searchLabel}
              placeholder={text.searchPlaceholder}
              className={cn(inputStyles, "w-56")}
            />
            <noscript>
              <button type="submit" className={buttonStyles({ variant: "secondary" })}>
                {text.searchButton}
              </button>
            </noscript>
          </Form>
        </div>
        <p className="mb-3 text-xs text-subtle">
          {upcoming ? text.statementPeriod.upcoming : text.statementPeriod.hint}
        </p>
        <PendingResults>
          <Card>
            <InvestorTable investors={result.rows} period={period} statements={statements} konten={konten} listQuery={listQuery} />
            {result.totalCount > 0 && (
              <Pagination result={result} basePath="/admin/investors" query={{ q: search, status, month: monthQuery }} />
            )}
          </Card>
        </PendingResults>
        </PendingResultsScope>
      </InvestorCodeEditor>
      {windowInvestor ? (
        <InvestorModal
          key={windowInvestor.id}
          title={windowInvestor.fullName}
          code={windowInvestor.investorCode}
          badge={windowInvestor.deactivatedAt ? <Badge>{messages.investorStatus.deactivated}</Badge> : undefined}
          subtitle={[
            windowInvestor.email ?? (windowInvestor.sharedEmail && text.investorDetail.sharedEmailShort(windowInvestor.sharedEmail)),
            text.investorModal.balance(format.currency(windowInvestor.balanceCents)),
            !windowInvestor.loginReady && messages.auth.pendingSetup,
          ].filter(Boolean).join(" · ")}
          initialTab={windowTab}
          closeHref={investorListHref(listQuery)}
          fullPageHrefs={{ view: `/admin/investors/${windowInvestor.id}`, edit: `/admin/investors/${windowInvestor.id}/edit` }}
          tabs={[
            {
              key: "zugang", label: text.investorModal.tabs.zugang, onlyWhileShown: true,
              content: (
                <InvestorAccess
                  id={windowInvestor.id}
                  investorCode={windowInvestor.investorCode}
                  fullName={windowInvestor.fullName}
                  email={windowInvestor.email ?? windowInvestor.sharedEmail}
                  loginReady={windowInvestor.loginReady}
                  inactive={windowInvestor.deactivatedAt !== null}
                />
              ),
            },
            {
              key: "sonstiges", label: text.investorModal.tabs.sonstiges,
              content: (
                <InvestorMonthTab
                  periodLabel={statementPeriodLabel(period, format)}
                  openingHeader={format.dayMonthName(period.from)}
                  closingHeader={addDays(period.to, 1).endsWith("-01") ? format.dayMonthName(addDays(period.to, 1)) : text.investorMonth.balanceAsOf(format.dayMonthName(period.to))}
                  statement={statements[windowInvestor.accountId]}
                  published={konten[windowInvestor.accountId]}
                />
              ),
            },
            {
              key: "partner", label: text.investorModal.tabs.partner,
              content: <InvestorPartnerTab investor={windowInvestor} tree={buildPartnerTree(windowInvestor.accountId, network, totals)} />,
            },
            {
              key: "konto", label: text.investorModal.tabs.konto,
              content: (
                <InvestorAccountSections
                  investor={windowInvestor}
                  showPartners={false}
                  ledgerPage={parsePageParam(params[INVESTOR_WINDOW_PARAMS.ledger])}
                  activityPage={parsePageParam(params[INVESTOR_WINDOW_PARAMS.activity])}
                  pager={{
                    basePath: "/admin/investors",
                    query: { ...listQuery, [INVESTOR_WINDOW_PARAMS.investor]: windowInvestor.id, [INVESTOR_WINDOW_PARAMS.tab]: "konto" },
                    ledgerParam: INVESTOR_WINDOW_PARAMS.ledger,
                    activityParam: INVESTOR_WINDOW_PARAMS.activity,
                  }}
                />
              ),
            },
            {
              key: "profil", label: text.investorModal.tabs.profil,
              content: <InvestorProfileSections investor={windowInvestor} showReferral={false} />,
            },
          ]}
        />
      ) : null}
    </>
  );
}
