CREATE TABLE "savings_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"amount_cents" bigint NOT NULL,
	"day_of_month" integer NOT NULL,
	"code" varchar(16) NOT NULL,
	"reference" varchar(64) NOT NULL,
	"deposit_account_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "savings_plans_code_unique" UNIQUE("code"),
	CONSTRAINT "savings_plans_amount_positive" CHECK ("savings_plans"."amount_cents" > 0),
	CONSTRAINT "savings_plans_day_range" CHECK ("savings_plans"."day_of_month" between 1 and 28)
);
--> statement-breakpoint
ALTER TABLE "deposits" ADD COLUMN "savings_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "savings_plans" ADD CONSTRAINT "savings_plans_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_plans" ADD CONSTRAINT "savings_plans_deposit_account_id_deposit_accounts_id_fk" FOREIGN KEY ("deposit_account_id") REFERENCES "public"."deposit_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "savings_plans_one_active_idx" ON "savings_plans" USING btree ("account_id") WHERE "savings_plans"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "savings_plans_deposit_account_idx" ON "savings_plans" USING btree ("deposit_account_id");--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_savings_plan_id_savings_plans_id_fk" FOREIGN KEY ("savings_plan_id") REFERENCES "public"."savings_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deposits_savings_plan_idx" ON "deposits" USING btree ("savings_plan_id","received_on");

-- Only the Next.js server may access this table. No browser Data API grants.
ALTER TABLE public."savings_plans" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."savings_plans" FROM PUBLIC, anon, authenticated;
