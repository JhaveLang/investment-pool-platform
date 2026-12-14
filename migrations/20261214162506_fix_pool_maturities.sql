-- "Ablauf Fix-Pool": the payout of a Fix-Pool the owner ran outside the platform, credited on its maturity day without a fee
-- and earning from that day (14 December 2026). One ledger line per maturity; the table is append-only like the ledger.
ALTER TYPE "public"."ledger_entry_type" ADD VALUE 'fix_pool_maturity';--> statement-breakpoint
CREATE TABLE "fix_pool_maturities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"amount_cents" bigint NOT NULL,
	"matured_on" date NOT NULL,
	"note" varchar(300),
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fix_pool_maturities_amount_positive" CHECK ("fix_pool_maturities"."amount_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "ledger_entries" DROP CONSTRAINT "ledger_entries_single_source";--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "fix_pool_maturity_id" uuid;--> statement-breakpoint
ALTER TABLE "fix_pool_maturities" ADD CONSTRAINT "fix_pool_maturities_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fix_pool_maturities" ADD CONSTRAINT "fix_pool_maturities_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fix_pool_maturities_account_idx" ON "fix_pool_maturities" USING btree ("account_id");--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_fix_pool_maturity_id_fix_pool_maturities_id_fk" FOREIGN KEY ("fix_pool_maturity_id") REFERENCES "public"."fix_pool_maturities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_fix_pool_maturity_once" ON "ledger_entries" USING btree ("fix_pool_maturity_id") WHERE "ledger_entries"."fix_pool_maturity_id" is not null;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_single_source" CHECK (num_nonnulls("ledger_entries"."deposit_id", "ledger_entries"."withdrawal_id", "ledger_entries"."return_period_id", "ledger_entries"."promo_booking_id", "ledger_entries"."transfer_id", "ledger_entries"."reward_entry_id", "ledger_entries"."opening_balance_id", "ledger_entries"."fix_pool_maturity_id") = case when "ledger_entries"."entry_type"::text = 'commission_correction' then 0 else 1 end);
--> statement-breakpoint
CREATE TRIGGER fix_pool_maturities_append_only
  BEFORE UPDATE OR DELETE ON fix_pool_maturities
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();--> statement-breakpoint
CREATE TRIGGER fix_pool_maturities_no_truncate
  BEFORE TRUNCATE ON fix_pool_maturities
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_mutation();--> statement-breakpoint
-- Only the Next.js server may access this table. No browser Data API grants.
ALTER TABLE public."fix_pool_maturities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON TABLE public."fix_pool_maturities" FROM PUBLIC, anon, authenticated;
