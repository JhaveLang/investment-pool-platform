DROP INDEX "ledger_opening_balance_once";--> statement-breakpoint
CREATE INDEX "ledger_entries_opening_balance_idx" ON "ledger_entries" USING btree ("opening_balance_id");