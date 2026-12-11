-- A fixed commission per monthly return instead of 15 % ("+170 Euro fix Own-Provision" in the owner's list, 11 December 2026).
ALTER TABLE "referrals" ADD COLUMN "fixed_commission_cents" bigint;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_fixed_commission_positive" CHECK ("referrals"."fixed_commission_cents" is null or "referrals"."fixed_commission_cents" > 0);
