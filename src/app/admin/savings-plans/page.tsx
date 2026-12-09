import Link from "@/components/ui/navigation-link";
import { SavingsPaymentButton } from "@/components/admin/savings-payment-button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TableBody, TableCell, TableHeaderCell } from "@/components/ui/table";
import { getI18n, pageMetadata } from "@/i18n/server";
import { todayIsoDate } from "@/lib/calendar";
import { isOverdue, nextExpectedDate } from "@/lib/savings-plans";
import { requireAdmin } from "@/server/auth/guards";
import { listSavingsPlans } from "@/server/queries/savings-plans";

export const generateMetadata = pageMetadata((messages) => messages.adminSavings.title);

/** Admin "Sparpläne": investors' standing orders, the next expected payment, and "Eingang erfassen" when it arrives. */
export default async function AdminSavingsPlansPage() {
  await requireAdmin();
  const { messages, format } = await getI18n();
  const text = messages.adminSavings;
  const plans = await listSavingsPlans();
  const today = todayIsoDate();

  return (
    <>
      <PageHeader title={text.title} description={text.subtitle} />
      <Card>
        {plans.length === 0 ? <EmptyState title={text.empty} /> : (
          <Table>
            <thead>
              <tr>
                <TableHeaderCell>{text.investor}</TableHeaderCell>
                <TableHeaderCell>{text.plan}</TableHeaderCell>
                <TableHeaderCell>{text.reference}</TableHeaderCell>
                <TableHeaderCell>{text.account}</TableHeaderCell>
                <TableHeaderCell>{text.next}</TableHeaderCell>
                <TableHeaderCell>{text.last}</TableHeaderCell>
                <TableHeaderCell>{text.actions}</TableHeaderCell>
              </tr>
            </thead>
            <TableBody>
              {plans.map((plan) => {
                const expectedOn = nextExpectedDate(plan, plan.lastReceivedOn ?? null);
                return (
                  <tr key={plan.id}>
                    <TableCell>
                      <Link prefetch={false} href={`/admin/investors/${plan.userId}`} className="font-medium text-fg hover:underline">{plan.investorName}</Link>
                      <p className="reference text-xs text-muted">{plan.investorCode ?? "—"}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <p className="font-medium text-fg">{text.monthly(format.currency(plan.amountCents), plan.dayOfMonth)}</p>
                      <p className="reference text-xs text-muted">{plan.code}</p>
                      {plan.deletedAt ? null : (
                        <p className="mt-1">
                          {plan.orderConfirmedAt
                            ? <Badge tone="success">{text.orderConfirmed(format.dateTime(plan.orderConfirmedAt))}</Badge>
                            : <Badge tone="neutral">{text.orderOpen}</Badge>}
                        </p>
                      )}
                    </TableCell>
                    <TableCell><span className="reference text-xs">{plan.reference}</span></TableCell>
                    <TableCell className="text-sm">{plan.accountLabel}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {plan.deletedAt ? <Badge tone="neutral">{text.deletedOn(format.dateTime(plan.deletedAt))}</Badge> : (
                        <>
                          <p className="text-sm">{text.expected(format.calendarDate(expectedOn))}</p>
                          {isOverdue(expectedOn, today) ? <Badge tone="warning">{text.overdue}</Badge> : null}
                        </>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {plan.lastReceivedOn ? `${format.calendarDate(plan.lastReceivedOn)} (${plan.payments})` : text.none}
                    </TableCell>
                    <TableCell>
                      <SavingsPaymentButton planId={plan.id} investorName={plan.investorName} amountCents={plan.amountCents} today={today} />
                    </TableCell>
                  </tr>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  );
}
