ALTER TABLE "payment_methods" DROP CONSTRAINT "payment_methods_destination";--> statement-breakpoint
ALTER TABLE "payout_plans" DROP CONSTRAINT "plan_destination";--> statement-breakpoint
ALTER TABLE "withdrawals" DROP CONSTRAINT "withdrawals_single_destination";--> statement-breakpoint
ALTER TABLE "payment_methods" ADD COLUMN "account_number" varchar(34);--> statement-breakpoint
ALTER TABLE "payment_methods" ADD COLUMN "bic" varchar(11);--> statement-breakpoint
ALTER TABLE "payment_methods" ADD COLUMN "bank_name" varchar(120);--> statement-breakpoint
ALTER TABLE "payment_methods" ADD COLUMN "memo" varchar(64);--> statement-breakpoint
ALTER TABLE "payout_plans" ADD COLUMN "account_number" varchar(34);--> statement-breakpoint
ALTER TABLE "payout_plans" ADD COLUMN "bic" varchar(11);--> statement-breakpoint
ALTER TABLE "payout_plans" ADD COLUMN "bank_name" varchar(120);--> statement-breakpoint
ALTER TABLE "payout_plans" ADD COLUMN "memo" varchar(64);--> statement-breakpoint
ALTER TABLE "withdrawals" ADD COLUMN "account_number" varchar(34);--> statement-breakpoint
ALTER TABLE "withdrawals" ADD COLUMN "bic" varchar(11);--> statement-breakpoint
ALTER TABLE "withdrawals" ADD COLUMN "bank_name" varchar(120);--> statement-breakpoint
ALTER TABLE "withdrawals" ADD COLUMN "memo" varchar(64);--> statement-breakpoint
CREATE UNIQUE INDEX "payment_methods_account_number_idx" ON "payment_methods" USING btree ("account_id","account_number","bic");--> statement-breakpoint
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_destination" CHECK (num_nonnulls("payment_methods"."iban", "payment_methods"."account_number", "payment_methods"."wallet_address") = 1 and ("payment_methods"."method" = 'bank_transfer') = ("payment_methods"."wallet_address" is null) and ("payment_methods"."account_number" is null or ("payment_methods"."bic" is not null and "payment_methods"."bank_name" is not null)) and ("payment_methods"."memo" is null or "payment_methods"."wallet_address" is not null) and ("payment_methods"."method" = 'bank_transfer') = ("payment_methods"."asset" is null));--> statement-breakpoint
ALTER TABLE "payout_plans" ADD CONSTRAINT "plan_destination" CHECK (num_nonnulls("payout_plans"."iban", "payout_plans"."account_number", "payout_plans"."wallet_address") = 1 and ("payout_plans"."method" = 'bank_transfer') = ("payout_plans"."wallet_address" is null) and ("payout_plans"."account_number" is null or ("payout_plans"."bic" is not null and "payout_plans"."bank_name" is not null)) and ("payout_plans"."memo" is null or "payout_plans"."wallet_address" is not null));--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_single_destination" CHECK (num_nonnulls("withdrawals"."iban", "withdrawals"."account_number", "withdrawals"."wallet_address") = 1 and ("withdrawals"."method" = 'bank_transfer') = ("withdrawals"."wallet_address" is null) and ("withdrawals"."account_number" is null or ("withdrawals"."bic" is not null and "withdrawals"."bank_name" is not null)) and ("withdrawals"."memo" is null or "withdrawals"."wallet_address" is not null));