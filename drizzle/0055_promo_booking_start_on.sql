-- The Fix-Pool start the investor chose instead of "after the 7-day processing" (owner's request, 22 December 2026).
ALTER TABLE "promo_bookings" ADD COLUMN "start_on" date;