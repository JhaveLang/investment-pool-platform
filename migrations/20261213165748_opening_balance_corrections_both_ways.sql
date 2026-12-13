-- Corrections of a carried-over opening balance may add or remove money (the owner's November method, 14 December 2026);
-- the balance itself stays one per account through opening_balances.
DROP INDEX IF EXISTS "ledger_opening_balance_once";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ledger_entries_opening_balance_idx" ON "ledger_entries" USING btree ("opening_balance_id");
