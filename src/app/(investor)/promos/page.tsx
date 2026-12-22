import { PromoBookingStatusBadge } from "@/components/status-badges";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { PageHeader } from "@/components/ui/page-header";
import { paymentLabel } from "@/lib/payment-rails";
import { getI18n, pageMetadata } from "@/i18n/server";
import { todayIsoDate } from "@/lib/calendar";
import { PromoBookingLink } from "@/components/promos/promo-booking-link";
import { blockedByOpenFixPool, estimatedPromoMaturityOn, getPromoBookingStatus } from "@/lib/promo";
import { requireInvestor } from "@/server/auth/guards";
import { getFixPoolWait, listInvestorPromoBookings, listPromoOffers } from "@/server/queries/promos";

export const generateMetadata = pageMetadata((messages) => messages.admin.promos.investorTitle);

export default async function InvestorPromosPage({ searchParams }: PageProps<"/promos">) {
  const user = await requireInvestor();
  const [{ messages, format }, offers, bookings, params, wait] = await Promise.all([
    getI18n(), listPromoOffers(), listInvestorPromoBookings(user.id), searchParams, getFixPoolWait(user.id),
  ]);
  const requested = bookings.find((booking) => booking.reference === params.requested);
  const text = messages.admin.promos;
  const internalWallet = paymentLabel(messages.paymentMethods, "internal");
  const today = todayIsoDate();
  const visibleOffers = offers.filter((offer) => offer.visible);
  const oneAtATime = blockedByOpenFixPool(today, bookings);
  return <>
    <PageHeader title={text.investorTitle} description={text.investorSubtitle} />
    {wait.waitDays > 0 ? (
      <p role="note" className="mb-4 rounded-lg bg-well px-3.5 py-2.5 text-sm text-muted">
        {text.newDepositNote(wait.waitDays)}
        {wait.bookableFrom ? <span className="mt-1 block font-medium text-fg">{text.waitAfterDeposit(format.calendarDate(wait.bookableFrom))}</span> : null}
      </p>
    ) : null}
    {requested && <FlashToast param="requested">{text.bookingRequested(requested.reference)}</FlashToast>}
    {visibleOffers.length === 0 ? <Card><EmptyState title={text.noOffers} /></Card> : (
      <div className="grid gap-4 lg:grid-cols-2">
        {visibleOffers.map((offer) => {
          const status = getPromoBookingStatus(offer, today);
          return <Card key={offer.id} className="overflow-hidden">
            <CardHeader title={offer.name} description={text.displayOnlyNote} icon="percent" action={
              <PromoBookingStatusBadge status={status} />
            } />
            <CardContent>
              {offer.details ? <p className="mb-5 whitespace-pre-line text-sm leading-relaxed text-muted">{offer.details}</p> : null}
              <dl className="grid grid-cols-2 gap-x-5 gap-y-4">
                {offer.bookingFrom && <div><dt className="label-caps text-subtle">{text.bookingFrom}</dt><dd>{format.calendarDate(offer.bookingFrom)}</dd></div>}
                <div><dt className="label-caps text-subtle">{text.bookingLabel}</dt><dd className="mt-1 font-medium text-fg">{offer.bookingUntil ? format.calendarDate(offer.bookingUntil) : text.noDeadline}</dd></div>
                <div><dt className="label-caps text-subtle">{text.term}</dt><dd className="mt-1 font-medium text-fg">{text.termUntil(format.month(estimatedPromoMaturityOn(today, offer.termMonths).slice(0, 7)))}</dd></div>
                <div><dt className="label-caps text-subtle">{text.minimum}</dt><dd className="mt-1 font-medium text-fg">{format.currency(offer.minDepositCents)}</dd></div>
                <div><dt className="label-caps text-subtle">{text.maximum}</dt><dd className="mt-1 font-medium text-fg">{format.currency(offer.maxDepositCents)}</dd></div>
                <div className="col-span-2 border-t border-line pt-4"><dt className="label-caps text-subtle">{text.totalReturnLabel}</dt><dd className="mt-1 font-display text-2xl font-semibold text-fg">{format.rate(offer.totalReturnBps * 100)}</dd></div>
              </dl>
              {status === "bookable" && (oneAtATime
                ? <p role="note" className="mt-5 rounded-lg bg-well px-3.5 py-2.5 text-sm text-muted">{messages.domainErrors.PROMO_ONE_AT_A_TIME}</p>
                : <PromoBookingLink promoId={offer.id} />)}
            </CardContent>
          </Card>;
        })}
      </div>
    )}
    <Card className="mt-5">
      <CardHeader title={text.myBookings} icon="clock" />
      <CardContent className="space-y-2">
        {bookings.length === 0 ? <p className="text-sm text-subtle">{text.noMyBookings}</p> : bookings.map((booking) => {
          const status = booking.status === "pending" ? text.statusPending : booking.status === "booked" ? text.statusBooked : booking.status === "rejected" ? text.statusRejected : text.statusMatured;
          const payoutCents = booking.amountCents + Math.floor(booking.amountCents * booking.totalReturnBps / 10_000);
          return <div key={booking.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-well px-3.5 py-2.5 text-sm"><span className="font-medium">{booking.promoName} · {booking.reference} · {internalWallet}</span><span className="text-muted">{status}{booking.status === "pending" && booking.startOn ? ` · ${text.startOnLabel(format.calendarDate(booking.startOn))}` : ""} · {format.currency(booking.amountCents)}{booking.maturityOn ? ` → ${format.currency(payoutCents)} · ${format.calendarDate(booking.maturityOn)}` : ""}</span></div>;
        })}
      </CardContent>
    </Card>
  </>;
}
