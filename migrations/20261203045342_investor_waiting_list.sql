CREATE TABLE "waiting_list_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" varchar(120) NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" text NOT NULL,
	"referrer_account_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waiting_list_applications_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "waiting_list_applications" ADD CONSTRAINT "waiting_list_applications_referrer_account_id_accounts_id_fk" FOREIGN KEY ("referrer_account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "waiting_list_arrival_idx" ON "waiting_list_applications" USING btree ("created_at","id");

-- Only the Next.js server may access these tables. No browser Data API grants.
ALTER TABLE public."waiting_list_applications" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."waiting_list_applications" FROM PUBLIC, anon, authenticated;
