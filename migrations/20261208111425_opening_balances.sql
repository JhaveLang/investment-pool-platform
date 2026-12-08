ALTER TYPE "public"."ledger_entry_type" ADD VALUE 'opening_balance';--> statement-breakpoint
CREATE TABLE "opening_balances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"balance_date" date NOT NULL,
	"amount_cents" bigint NOT NULL,
	"source_code" varchar(20) NOT NULL,
	"source_url" text NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opening_balances_account_unique" UNIQUE("account_id"),
	CONSTRAINT "opening_balances_amount_positive" CHECK ("opening_balances"."amount_cents" > 0),
	CONSTRAINT "opening_balances_first_of_month" CHECK (extract(day from "opening_balances"."balance_date") = 1)
);
--> statement-breakpoint
ALTER TABLE "ledger_entries" DROP CONSTRAINT "ledger_entries_single_source";--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "opening_balance_id" uuid;--> statement-breakpoint
ALTER TABLE "opening_balances" ADD CONSTRAINT "opening_balances_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_balances" ADD CONSTRAINT "opening_balances_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_opening_balance_id_opening_balances_id_fk" FOREIGN KEY ("opening_balance_id") REFERENCES "public"."opening_balances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_opening_balance_once" ON "ledger_entries" USING btree ("opening_balance_id");--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_single_source" CHECK (num_nonnulls("ledger_entries"."deposit_id", "ledger_entries"."withdrawal_id", "ledger_entries"."return_period_id", "ledger_entries"."promo_booking_id", "ledger_entries"."transfer_id", "ledger_entries"."reward_entry_id", "ledger_entries"."opening_balance_id") = 1);--> statement-breakpoint
CREATE TRIGGER opening_balances_append_only
  BEFORE UPDATE OR DELETE ON opening_balances
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();
--> statement-breakpoint
CREATE TRIGGER opening_balances_no_truncate
  BEFORE TRUNCATE ON opening_balances
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_mutation();


-- Only the Next.js server may access these tables. No browser Data API grants.
ALTER TABLE public."opening_balances" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."opening_balances" FROM PUBLIC, anon, authenticated;
