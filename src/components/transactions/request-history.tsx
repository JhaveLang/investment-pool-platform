import { paymentLabel, payoutLabel } from "@/lib/payment-rails";
import { DepositStatusBadge, WithdrawalStatusBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { Table, TableBody, TableCell, TableHeaderCell } from "@/components/ui/table";
import { getI18n } from "@/i18n/server";
import { CryptoValueLine } from "@/components/transactions/crypto-value-line";
import { cn } from "@/lib/cn";
import { addCalendarMonths } from "@/lib/calendar";
import { formatPayoutDestination } from "@/lib/iban";
import { accountsFor, preferredAccounts, type DepositAccount } from "@/lib/deposit-accounts";
import type { RecentDeposit, RecentWithdrawal } from "@/server/queries/investor";
import { buttonStyles } from "@/components/ui/button";
import { PendingDepositDetails } from "./report-sent-button";

const cardStyles = "flex items-start justify-between gap-3 rounded-xl bg-raised p-3";

/** `emptyText` replaces the investor's own wording when the admin looks at the history. */
type DepositHistoryProps = {
  deposits: RecentDeposit[];
  emptyText?: string;
  /** On the investor's own page: pending deposits get a button with the account to send the money to. */
  depositAccounts?: DepositAccount[];
};

export async function DepositHistory({ deposits, emptyText, depositAccounts }: DepositHistoryProps) {
  const { messages, format } = await getI18n();
  const columns = messages.columns;
  const text = messages.deposits;
  // Booked but not yet reported sent: only the investor sees it, the team doesn't yet (owner, 18.12.2026).
  const statusBadge = (deposit: RecentDeposit) =>
    deposit.status === "pending" && !deposit.paymentReportedAt
      ? <Badge tone="neutral">{text.notSentBadge}</Badge>
      : <DepositStatusBadge status={deposit.status} />;
  const paymentDetails = (deposit: RecentDeposit) => {
    if (!depositAccounts || deposit.status !== "pending") return null;
    // The account chosen with the deposit; for older deposits, the only active account for its method and coin.
    const fallback = preferredAccounts(accountsFor(depositAccounts, deposit.method, deposit.asset, deposit.amountCents));
    const account = depositAccounts.find((candidate) => candidate.id === deposit.depositAccountId) ?? (fallback.length === 1 ? fallback[0] : undefined);
    return (
      <>
        {deposit.paymentReportedAt ? <Badge tone="success">{text.paymentReportedBadge}</Badge> : null}
        <PendingDepositDetails depositId={deposit.id} reference={deposit.reference} reported={Boolean(deposit.paymentReportedAt)}
          account={account} amountCents={deposit.amountCents} title={messages.receiving.detailsTitle}
          description={messages.receiving.detailsDescription} triggerLabel={messages.receiving.showDetails}
          triggerClassName={buttonStyles({ variant: "secondary", size: "sm", className: "whitespace-nowrap" })} />
      </>
    );
  };

  if (deposits.length === 0) {
    return <EmptyState title={emptyText ?? text.empty} />;
  }
  return (
    <>
      <ul className="flex flex-col gap-2 px-3 pb-3 md:hidden">
        {deposits.map((deposit) => (
          <li key={deposit.id} className={cardStyles}>
            <div className="flex min-w-0 gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-400/10 text-accent-400">
                <Icon name="arrowDownLeft" className="size-[18px]" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-fg">{paymentLabel(messages.paymentMethods, deposit.method, deposit.asset)}</p>
                <p className="text-xs text-muted">{format.dateTime(deposit.createdAt)}</p>
                {deposit.promoOfferName ? <p className="mt-1 text-xs font-medium text-accent-400">{deposit.promoOfferName}</p> : null}
                {deposit.promoOfferName && deposit.receivedOn && deposit.promoTermMonths ? <p className="text-xs text-muted">{text.promoMatures(format.calendarDate(addCalendarMonths(deposit.receivedOn, deposit.promoTermMonths)))}</p> : null}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="amount text-sm font-bold text-gain">{format.signedCurrency(deposit.amountCents)}</span>
              <CryptoValueLine amountCents={deposit.amountCents} method={deposit.method} asset={deposit.asset} requestedAt={deposit.createdAt} />
              {deposit.feeCents > 0 ? (
                <span className="amount text-xs text-subtle">
                  {text.credited(format.currency(deposit.amountCents - deposit.feeCents))}
                </span>
              ) : null}
              <div className="mt-1 flex flex-col items-end gap-2">
                {statusBadge(deposit)}
                {paymentDetails(deposit)}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden md:block">
        <Table>
          <thead>
            <tr>
              <TableHeaderCell>{columns.date}</TableHeaderCell>
              <TableHeaderCell>{columns.method}</TableHeaderCell>
              <TableHeaderCell className="text-right">{columns.amount}</TableHeaderCell>
              <TableHeaderCell>{columns.status}</TableHeaderCell>
            </tr>
          </thead>
          <TableBody>
            {deposits.map((deposit) => (
              <tr key={deposit.id}>
                <TableCell className="whitespace-nowrap">{format.dateTime(deposit.createdAt)}</TableCell>
                <TableCell className="whitespace-nowrap">{paymentLabel(messages.paymentMethods, deposit.method, deposit.asset)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <p className="amount font-semibold text-fg">{format.currency(deposit.amountCents)}</p>
                  <CryptoValueLine amountCents={deposit.amountCents} method={deposit.method} asset={deposit.asset} requestedAt={deposit.createdAt} />
                  {deposit.feeCents > 0 ? (
                    <p className="amount text-xs text-subtle">
                      {text.credited(format.currency(deposit.amountCents - deposit.feeCents))}
                    </p>
                  ) : null}
                </TableCell>
                <TableCell>
                  {/* Badge and the payment-details button side by side with room between them, stacked when narrow. */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    {statusBadge(deposit)}
                    {paymentDetails(deposit)}
                  </div>
                  {deposit.receivedOn ? (
                    <p className="mt-1 text-xs whitespace-nowrap text-subtle">
                      {text.receivedOn(format.calendarDate(deposit.receivedOn))}
                    </p>
                  ) : null}
                  {deposit.promoOfferName ? <p className="mt-1 text-xs font-medium text-accent-400">{deposit.promoOfferName}</p> : null}
                  {deposit.promoOfferName && deposit.receivedOn && deposit.promoTermMonths ? <p className="mt-1 text-xs whitespace-nowrap text-muted">{text.promoMatures(format.calendarDate(addCalendarMonths(deposit.receivedOn, deposit.promoTermMonths)))}</p> : null}
                </TableCell>
              </tr>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

export async function WithdrawalHistory({
  withdrawals,
  emptyText,
}: {
  withdrawals: RecentWithdrawal[];
  emptyText?: string;
}) {
  const { messages, format } = await getI18n();
  const columns = messages.columns;
  const text = messages.withdrawals;

  if (withdrawals.length === 0) {
    return <EmptyState title={emptyText ?? text.empty} />;
  }
  return (
    <>
      <ul className="flex flex-col gap-2 px-3 pb-3 md:hidden">
        {withdrawals.map((withdrawal) => (
          <li key={withdrawal.id} className={cardStyles}>
            <div className="flex min-w-0 gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-overlay text-muted">
                <Icon name="arrowUpRight" className="size-[18px]" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-fg">{payoutLabel(messages.paymentMethods, messages.savedMethods.internationalBank, withdrawal)}</p>
                <p className="text-xs text-muted">{format.dateTime(withdrawal.createdAt)}</p>
                <p className={cn("reference text-xs text-subtle", withdrawal.iban ? "truncate" : "break-all")}>
                  {formatPayoutDestination(withdrawal)}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="amount text-sm font-bold text-loss">
                {format.signedCurrency(-withdrawal.amountCents)}
              </span>
              <CryptoValueLine amountCents={withdrawal.amountCents} method={withdrawal.method} asset={withdrawal.asset} requestedAt={withdrawal.createdAt} />
              {withdrawal.feeCents > 0 ? (
                <span className="amount text-xs text-subtle">
                  {text.debited(format.currency(withdrawal.amountCents + withdrawal.feeCents))}
                </span>
              ) : null}
              <WithdrawalStatusBadge status={withdrawal.status} />
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden md:block">
        <Table>
          <thead>
            <tr>
              <TableHeaderCell>{columns.date}</TableHeaderCell>
              <TableHeaderCell>{columns.destination}</TableHeaderCell>
              <TableHeaderCell className="text-right">{columns.amount}</TableHeaderCell>
              <TableHeaderCell>{columns.status}</TableHeaderCell>
            </tr>
          </thead>
          <TableBody>
            {withdrawals.map((withdrawal) => (
              <tr key={withdrawal.id}>
                <TableCell className="whitespace-nowrap">{format.dateTime(withdrawal.createdAt)}</TableCell>
                <TableCell>
                  <p className="text-xs text-subtle">{payoutLabel(messages.paymentMethods, messages.savedMethods.internationalBank, withdrawal)}</p>
                  <p className={cn("reference max-w-48 text-xs", !withdrawal.iban && "break-all")}>
                    {formatPayoutDestination(withdrawal)}
                  </p>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <p className="amount font-semibold text-fg">{format.currency(withdrawal.amountCents)}</p>
                  <CryptoValueLine amountCents={withdrawal.amountCents} method={withdrawal.method} asset={withdrawal.asset} requestedAt={withdrawal.createdAt} />
                  {withdrawal.feeCents > 0 ? (
                    <p className="amount text-xs text-subtle">
                      {text.debited(format.currency(withdrawal.amountCents + withdrawal.feeCents))}
                    </p>
                  ) : null}
                </TableCell>
                <TableCell>
                  <WithdrawalStatusBadge status={withdrawal.status} />
                  {withdrawal.reviewNote ? (
                    <p className="mt-1 max-w-48 text-xs text-subtle">{withdrawal.reviewNote}</p>
                  ) : null}
                </TableCell>
              </tr>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
