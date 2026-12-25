import { HolderName } from "./holder-name";
import { paymentLabel, payoutLabel } from "@/lib/payment-rails";
import {
  approveWithdrawalAction,
  reconcileDepositAction,
  rejectDepositAction,
  rejectWithdrawalAction,
} from "@/actions/admin";
import { DepositStatusBadge, WithdrawalStatusBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHeaderCell } from "@/components/ui/table";
import { getI18n } from "@/i18n/server";
import { CryptoValueLine } from "@/components/transactions/crypto-value-line";
import { reviewSummary } from "@/lib/approval-queue";
import { todayIsoDate } from "@/lib/calendar";
import { formatIsoDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { formatPayoutDestination } from "@/lib/iban";
import { payoutDeadline } from "@/lib/returns";
import type { DepositReviewRow, WithdrawalReviewRow } from "@/server/queries/admin";
import { InvestorCode } from "./investor-code";
import { loadDepositChart } from "@/server/queries/deposit-chart";
import { ReviewActions } from "./review-actions";

function InvestorCell({ name, code, email }: { name: string; code: string | null; email: string | null }) {
  return (
    <TableCell>
      <p className="font-medium text-fg">
        {name} <InvestorCode code={code} />
      </p>
      <p className="text-xs text-subtle">{email}</p>
    </TableCell>
  );
}

type ReviewInfoProps = {
  reviewedAt: Date | null;
  note: string | null;
  /** Receipt date of a reconciled deposit. */
  receivedOn?: string | null;
};

/** When and how a record was decided, shown under its status badge. */
async function ReviewInfo({ reviewedAt, note, receivedOn }: ReviewInfoProps) {
  const { messages, format } = await getI18n();
  return (
    <div className="mt-1 space-y-0.5 text-xs text-subtle">
      {reviewedAt ? <p className="whitespace-nowrap">{format.dateTime(reviewedAt)}</p> : null}
      {receivedOn ? (
        <p className="whitespace-nowrap">{messages.deposits.receivedOn(format.calendarDate(receivedOn))}</p>
      ) : null}
      {note ? <p className="max-w-56 text-muted">{note}</p> : null}
    </div>
  );
}

/** Gross amount with the fee-adjusted figure underneath: credited for deposits, debited for withdrawals. */
async function AmountCell({ amountCents, detail, payout }: { amountCents: number; detail?: string; payout?: { method: string | null; asset: string | null; createdAt: Date } }) {
  const { format } = await getI18n();
  return (
    <TableCell className="text-right whitespace-nowrap">
      <p className="amount font-medium text-fg">{format.currency(amountCents)}</p>
      {payout ? <CryptoValueLine amountCents={amountCents} method={payout.method} asset={payout.asset} requestedAt={payout.createdAt} /> : null}
      {detail ? <p className="amount text-xs text-subtle">{detail}</p> : null}
    </TableCell>
  );
}

export async function DepositReviewTable({ deposits }: { deposits: DepositReviewRow[] }) {
  const { messages, format } = await getI18n();
  const columns = messages.columns;
  const reviewText = messages.admin.review;
  const today = todayIsoDate();

  if (deposits.length === 0) {
    return <EmptyState title={messages.admin.depositsEmpty} />;
  }
  // The coin's price chart for each crypto deposit still to confirm (prices are cached, so this is one fetch at most).
  const charts = new Map(await Promise.all(deposits.filter((deposit) => deposit.status === "pending")
    .map(async (deposit) => [deposit.id, await loadDepositChart(deposit)] as const)));
  return (
    <Table>
      <thead>
        <tr>
          <TableHeaderCell>{columns.date}</TableHeaderCell>
          <TableHeaderCell>{columns.investor}</TableHeaderCell>
          <TableHeaderCell>{columns.method}</TableHeaderCell>
          <TableHeaderCell className="text-right">{columns.amount}</TableHeaderCell>
          <TableHeaderCell>{columns.status}</TableHeaderCell>
          <TableHeaderCell>{columns.actions}</TableHeaderCell>
        </tr>
      </thead>
      <TableBody>
        {deposits.map((deposit) => {
          const bookedOn = formatIsoDate(deposit.createdAt);
          return (
            <tr key={deposit.id}>
              <TableCell className="whitespace-nowrap">{format.dateTime(deposit.createdAt)}</TableCell>
              <InvestorCell name={deposit.investorName} code={deposit.investorCode} email={deposit.investorEmail} />
              <TableCell className="whitespace-nowrap">
                <p className="text-xs text-subtle">{paymentLabel(messages.paymentMethods, deposit.method, deposit.asset)}</p>
                <HolderName label={reviewText.payer} name={deposit.payerName} missing={reviewText.payerMissing} hasDestination={deposit.status === "pending"} />
                {deposit.depositAccountLabel ? <p className="text-xs text-muted">{messages.receiving.toAccount(deposit.depositAccountLabel)}</p> : null}
                {deposit.promoName && deposit.promoTermMonths ? <p className="mt-1 text-xs font-medium text-accent-400">{deposit.promoName} · {messages.admin.promos.months(deposit.promoTermMonths)}</p> : null}
              </TableCell>
              <AmountCell
                amountCents={deposit.amountCents}
                payout={deposit}
                detail={
                  deposit.feeCents > 0
                    ? messages.deposits.credited(format.currency(deposit.amountCents - deposit.feeCents))
                    : undefined
                }
              />
              <TableCell>
                <DepositStatusBadge status={deposit.status} />
                {deposit.status === "pending" && deposit.paymentReportedAt ? (
                  <p className="mt-1"><Badge tone="success">{reviewText.paymentReported(format.dateTime(deposit.paymentReportedAt))}</Badge></p>
                ) : null}
                <ReviewInfo reviewedAt={deposit.reviewedAt} note={deposit.reviewNote} receivedOn={deposit.receivedOn} />
              </TableCell>
              <TableCell>
                {deposit.status === "pending" ? (
                  <ReviewActions
                    approveAction={reconcileDepositAction.bind(null, deposit.id)}
                    rejectAction={rejectDepositAction.bind(null, deposit.id)}
                    approveLabel={reviewText.reconcile}
                    rejectLabel={reviewText.cancelDeposit}
                    kind="deposit"
                    summary={reviewSummary(deposit, format.currency(deposit.amountCents))}
                    receivedOn={{ defaultValue: bookedOn, min: bookedOn, max: today }}
                    receivedAmount={deposit.method === "crypto" ? { requestedCents: deposit.amountCents } : undefined}
                    chart={charts.get(deposit.id)}
                  />
                ) : (
                  messages.common.emptyValue
                )}
              </TableCell>
            </tr>
          );
        })}
      </TableBody>
    </Table>
  );
}

export async function WithdrawalReviewTable({ withdrawals }: { withdrawals: WithdrawalReviewRow[] }) {
  const { messages, format } = await getI18n();
  const columns = messages.columns;
  const reviewText = messages.admin.review;
  const today = todayIsoDate();

  if (withdrawals.length === 0) {
    return <EmptyState title={messages.admin.withdrawalsEmpty} />;
  }
  return (
    <Table>
      <thead>
        <tr>
          <TableHeaderCell>{columns.date}</TableHeaderCell>
          <TableHeaderCell>{columns.investor}</TableHeaderCell>
          <TableHeaderCell>{columns.destination}</TableHeaderCell>
          <TableHeaderCell className="text-right">{columns.amount}</TableHeaderCell>
          <TableHeaderCell>{columns.status}</TableHeaderCell>
          <TableHeaderCell>{columns.actions}</TableHeaderCell>
        </tr>
      </thead>
      <TableBody>
        {withdrawals.map((withdrawal) => {
          const dueOn = payoutDeadline(formatIsoDate(withdrawal.createdAt));
          const isOverdue = withdrawal.status === "pending" && dueOn < today;
          return (
            <tr key={withdrawal.id}>
              <TableCell className="whitespace-nowrap">
                <p>{format.dateTime(withdrawal.createdAt)}</p>
                {withdrawal.status === "pending" ? (
                  <p className={isOverdue ? "text-xs font-medium text-loss" : "text-xs text-subtle"}>
                    {columns.payoutDue(format.calendarDate(dueOn))}
                  </p>
                ) : null}
              </TableCell>
              <InvestorCell
                name={withdrawal.investorName}
                code={withdrawal.investorCode}
                email={withdrawal.investorEmail}
              />
              <TableCell>
                <p className="text-xs text-subtle">{payoutLabel(messages.paymentMethods, messages.savedMethods.internationalBank, withdrawal)}</p>
                <HolderName label={reviewText.recipient} name={withdrawal.accountHolder} missing={reviewText.recipientMissing}
                  hasDestination={Boolean(withdrawal.iban || withdrawal.accountNumber || withdrawal.walletAddress)} />
                <p className={cn("reference max-w-56 text-xs", !withdrawal.iban && "break-all")}>
                  {formatPayoutDestination(withdrawal)}
                </p>
              </TableCell>
              <AmountCell
                amountCents={withdrawal.amountCents}
                payout={withdrawal}
                detail={
                  withdrawal.feeCents > 0
                    ? messages.withdrawals.debited(format.currency(withdrawal.amountCents + withdrawal.feeCents))
                    : undefined
                }
              />
              <TableCell>
                <WithdrawalStatusBadge status={withdrawal.status} />
                <ReviewInfo reviewedAt={withdrawal.reviewedAt} note={withdrawal.reviewNote} />
              </TableCell>
              <TableCell>
                {withdrawal.status === "pending" ? (
                  <ReviewActions
                    approveAction={approveWithdrawalAction.bind(null, withdrawal.id)}
                    rejectAction={rejectWithdrawalAction.bind(null, withdrawal.id)}
                    approveLabel={reviewText.approve}
                    rejectLabel={reviewText.reject}
                    kind="withdrawal"
                    summary={reviewSummary(withdrawal, format.currency(withdrawal.amountCents))}
                  />
                ) : (
                  messages.common.emptyValue
                )}
              </TableCell>
            </tr>
          );
        })}
      </TableBody>
    </Table>
  );
}
