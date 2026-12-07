ALTER TABLE "payout_plans" ADD COLUMN "account_holder" varchar(120);--> statement-breakpoint
ALTER TABLE "withdrawals" ADD COLUMN "account_holder" varchar(120);