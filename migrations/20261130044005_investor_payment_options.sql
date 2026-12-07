ALTER TYPE "public"."ledger_entry_type" ADD VALUE 'transfer_in';--> statement-breakpoint
ALTER TYPE "public"."ledger_entry_type" ADD VALUE 'transfer_out';--> statement-breakpoint
ALTER TYPE "public"."ledger_entry_type" ADD VALUE 'partner_commission';--> statement-breakpoint
CREATE TABLE "payout_plans" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"mode" varchar(12) NOT NULL,
	"amount_cents" bigint,
	"method" "payment_method" NOT NULL,
	"asset" varchar(24),
	"iban" varchar(34),
	"wallet_address" varchar(128),
	"starts_on" date NOT NULL,
	CONSTRAINT "plan_amount" CHECK (("payout_plans"."mode" = 'fixed' and "payout_plans"."amount_cents" is not null and "payout_plans"."amount_cents" >= 10000 and "payout_plans"."amount_cents" % 100 = 0) or ("payout_plans"."mode" = 'rewards' and "payout_plans"."amount_cents" is null)),
	CONSTRAINT "plan_destination" CHECK (num_nonnulls("payout_plans"."iban", "payout_plans"."wallet_address") = 1 and ("payout_plans"."method" = 'bank_transfer') = ("payout_plans"."iban" is not null))
);
--> statement-breakpoint
CREATE TABLE "referrals" (
	"client_account_id" uuid PRIMARY KEY NOT NULL,
	"partner_account_id" uuid NOT NULL,
	CONSTRAINT "referral_distinct" CHECK ("referrals"."client_account_id" <> "referrals"."partner_account_id")
);
--> statement-breakpoint
CREATE TABLE "client_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sender_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"amount_cents" bigint NOT NULL,
	"reference" varchar(32) NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_transfers_reference_unique" UNIQUE("reference"),
	CONSTRAINT "transfer_valid" CHECK ("client_transfers"."sender_id" <> "client_transfers"."recipient_id" and "client_transfers"."amount_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "ledger_entries" DROP CONSTRAINT "ledger_entries_single_source";--> statement-breakpoint
ALTER TABLE "promo_offers" ALTER COLUMN "booking_until" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "deposits" ADD COLUMN "asset" varchar(24);--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "transfer_id" uuid;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "reward_entry_id" bigint;--> statement-breakpoint
ALTER TABLE "promo_offers" ADD COLUMN "booking_from" date;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD COLUMN "asset" varchar(24);--> statement-breakpoint
ALTER TABLE "payout_plans" ADD CONSTRAINT "payout_plans_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_client_account_id_accounts_id_fk" FOREIGN KEY ("client_account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_partner_account_id_accounts_id_fk" FOREIGN KEY ("partner_account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_transfers" ADD CONSTRAINT "client_transfers_sender_id_accounts_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_transfers" ADD CONSTRAINT "client_transfers_recipient_id_accounts_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transfer_retry" ON "client_transfers" USING btree ("sender_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_transfer_id_client_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "public"."client_transfers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_reward_entry_id_ledger_entries_id_fk" FOREIGN KEY ("reward_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_commission_once" ON "ledger_entries" USING btree ("reward_entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_transfer_once" ON "ledger_entries" USING btree ("transfer_id","entry_type");--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_single_source" CHECK (num_nonnulls("ledger_entries"."deposit_id", "ledger_entries"."withdrawal_id", "ledger_entries"."return_period_id", "ledger_entries"."promo_booking_id", "ledger_entries"."transfer_id", "ledger_entries"."reward_entry_id") = 1);
--> statement-breakpoint
INSERT INTO promo_offers (name, booking_from, booking_until, min_deposit_cents, max_deposit_cents, term_months, total_return_bps)
VALUES ('FIX Rendite Pool 7', '2026-12-08', NULL, 100000, 2000000, 7, 4000),
       ('FIX Rendite Pool 11', '2026-12-08', '2026-12-25', 100000, 2000000, 11, 7200);

-- Only the Next.js server may access these tables. No browser Data API grants.
ALTER TABLE public."payout_plans" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."payout_plans" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."referrals" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."referrals" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."client_transfers" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."client_transfers" FROM PUBLIC, anon, authenticated;
