import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PromoBookingForm } from "@/components/promos/promo-booking-form";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n } from "@/i18n/server";
import { addDays, todayIsoDate } from "@/lib/calendar";
import { estimatedPromoMaturityOn, fixPoolBookingBlock, isPromoBookable, maxPromoBookingCents, MIN_STANDARD_POOL_BALANCE_CENTS, PROMO_PROCESSING_DAYS, PROMO_START_MAX_DAYS } from "@/lib/promo";
import { requireInvestor } from "@/server/auth/guards";
import { getAccountOverview } from "@/server/queries/investor";
import { getFixPoolWait, getPromoOffer, listInvestorPromoBookings } from "@/server/queries/promos";

export default async function BookPromoPage({ params }: PageProps<"/promos/[promoId]/book">) {
  const user = await requireInvestor();
  const { promoId } = await params;
  const [offer, overview, { messages, format }, wait] = await Promise.all([getPromoOffer(promoId), getAccountOverview(user.id), getI18n(), getFixPoolWait(user.id)]);
  if (!offer) notFound();
  if (!isPromoBookable(offer, todayIsoDate())) redirect("/promos");
  if (fixPoolBookingBlock(todayIsoDate(), offer.id, await listInvestorPromoBookings(user.id))) redirect("/promos");
  const reservedCents = overview.reservedCents + overview.pendingPromoCents;
  const bookableCents = maxPromoBookingCents(offer, overview);
  const text = messages.admin.promos;
  return <>
    <PageHeader title={offer.name} description={wait.waitDays > 0 ? `${text.bookingTerms} ${text.newDepositNote(wait.waitDays)}` : text.bookingTerms} actions={<Link className="text-sm text-accent-700 underline" href="/promos">{text.backToPromos}</Link>} />
    <Card className="max-w-2xl"><CardHeader title={text.requestBooking} icon="percent" />
      <CardContent className="space-y-5">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-subtle">{text.minimum}</dt><dd className="font-medium">{format.currency(offer.minDepositCents)}</dd></div>
          <div><dt className="text-subtle">{text.maximum}</dt><dd className="font-medium">{format.currency(offer.maxDepositCents)}</dd></div>
          <div><dt className="text-subtle">{text.term}</dt><dd className="font-medium">{text.termUntil(format.month(estimatedPromoMaturityOn(todayIsoDate(), offer.termMonths).slice(0, 7)))}</dd></div>
          <div><dt className="text-subtle">{text.totalReturnLabel}</dt><dd className="font-medium">{format.rate(offer.totalReturnBps * 100)}</dd></div>
        </dl>
        <dl className="space-y-2 border-t border-line pt-4 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt>{messages.dashboard.balance}</dt>
            <dd className="amount font-medium">{format.currency(overview.balanceCents)}</dd>
          </div>
          {overview.lockedCents > 0 && (
            <div className="flex items-baseline justify-between gap-3">
              <dt>{messages.dashboard.locked}
                {overview.nextUnlockOn && <span className="block text-xs text-subtle">{messages.dashboard.nextDepositUnlock(format.calendarDate(overview.nextUnlockOn))}</span>}
              </dt>
              <dd className="amount">{format.currency(overview.lockedCents)}</dd>
            </div>
          )}
          {reservedCents > 0 && (
            <div className="flex items-baseline justify-between gap-3">
              <dt>{text.pendingReservations}</dt>
              <dd className="amount">{format.currency(reservedCents)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3 font-semibold">
            <dt>{text.availableTransfer}</dt>
            <dd className="amount">{format.currency(bookableCents)}</dd>
          </div>
        </dl>
        {wait.bookableFrom ? (
          <p role="status" className="rounded-lg bg-well p-3 text-sm font-medium text-fg">{text.waitAfterDeposit(format.calendarDate(wait.bookableFrom))}</p>
        ) : bookableCents === 0 ? (
          <p role="status" className="rounded-lg bg-well p-3 text-sm text-muted">
            {text.notEnoughTransferable(format.currency(offer.minDepositCents + MIN_STANDARD_POOL_BALANCE_CENTS), format.currency(MIN_STANDARD_POOL_BALANCE_CENTS))}
          </p>
        ) : (
          <PromoBookingForm promoId={offer.id} idempotencyKey={randomUUID()} minCents={offer.minDepositCents} maxCents={bookableCents}
            earliestStart={addDays(todayIsoDate(), PROMO_PROCESSING_DAYS)} latestStart={addDays(todayIsoDate(), PROMO_START_MAX_DAYS)} />
        )}
      </CardContent>
    </Card>
  </>;
}
