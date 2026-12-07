CREATE TABLE "published_account_statements" (
	"account_id" uuid NOT NULL,
	"latest_balance_date" date NOT NULL,
	"source_code" varchar(20) NOT NULL,
	"source_url" text NOT NULL,
	"months" jsonb NOT NULL,
	"notes" text NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "published_account_statements_account_id_latest_balance_date_pk" PRIMARY KEY("account_id","latest_balance_date")
);
--> statement-breakpoint
ALTER TABLE "published_account_statements" ADD CONSTRAINT "published_account_statements_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;

-- Only the Next.js server may access these tables. No browser Data API grants.
ALTER TABLE public."published_account_statements" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."published_account_statements" FROM PUBLIC, anon, authenticated;
