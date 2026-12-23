-- The bank holder's address (street and house number; postal code and city) for bank payouts: the bank for payouts up to 800 € needs it (owner, 23.12.2026).
ALTER TABLE "payment_methods" ADD COLUMN "holder_street" varchar(120);--> statement-breakpoint
ALTER TABLE "payment_methods" ADD COLUMN "holder_city" varchar(120);--> statement-breakpoint
ALTER TABLE "payout_plans" ADD COLUMN "holder_street" varchar(120);--> statement-breakpoint
ALTER TABLE "payout_plans" ADD COLUMN "holder_city" varchar(120);--> statement-breakpoint
ALTER TABLE "withdrawals" ADD COLUMN "holder_street" varchar(120);--> statement-breakpoint
ALTER TABLE "withdrawals" ADD COLUMN "holder_city" varchar(120);