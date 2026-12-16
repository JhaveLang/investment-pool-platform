-- Payouts booked by a payout plan at the month's close earn the whole month they are paid in; any other payout stops
-- earning on its request day (the owner's rules and figures of 14-16 December 2026).
ALTER TABLE "withdrawals" ADD COLUMN "scheduled" boolean DEFAULT false NOT NULL;