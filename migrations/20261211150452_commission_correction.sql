-- A booking type for corrections of partner commission already booked ("Korrektur Partner-Provision", 11 December 2026).
-- It has no source row, so the single-source rule allows none for it; the audit log records what it corrects.
ALTER TYPE "public"."ledger_entry_type" ADD VALUE 'commission_correction';--> statement-breakpoint
ALTER TABLE "ledger_entries" DROP CONSTRAINT "ledger_entries_single_source";--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_single_source" CHECK (num_nonnulls("ledger_entries"."deposit_id", "ledger_entries"."withdrawal_id", "ledger_entries"."return_period_id", "ledger_entries"."promo_booking_id", "ledger_entries"."transfer_id", "ledger_entries"."reward_entry_id", "ledger_entries"."opening_balance_id") = case when "ledger_entries"."entry_type"::text = 'commission_correction' then 0 else 1 end);
