-- A monthly payout can be split over several payout accounts (e.g. 990 € to each of three bank accounts), so a plan
-- row gets its own id and an account may hold several.
ALTER TABLE "payout_plans" DROP CONSTRAINT "payout_plans_pkey";--> statement-breakpoint
ALTER TABLE "payout_plans" ADD COLUMN "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
CREATE INDEX "payout_plans_account_idx" ON "payout_plans" USING btree ("account_id");
