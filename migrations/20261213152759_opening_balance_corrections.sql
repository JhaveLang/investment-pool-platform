-- Corrections of a carried-over opening balance (e.g. the 2 % bank fee missed on November deposits, 13 December 2026)
-- are negative lines on the same opening balance; the balance itself is still booked only once.
DROP INDEX "ledger_opening_balance_once";--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_opening_balance_once" ON "ledger_entries" USING btree ("opening_balance_id") WHERE "ledger_entries"."amount_cents" > 0;
