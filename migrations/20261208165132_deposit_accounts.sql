CREATE TABLE "deposit_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" varchar(8) NOT NULL,
	"label" varchar(80) NOT NULL,
	"account_holder" varchar(120),
	"iban" varchar(34),
	"account_number" varchar(34),
	"bic" varchar(11),
	"bank_name" varchar(120),
	"asset" varchar(24),
	"wallet_address" varchar(128),
	"memo" varchar(64),
	"note" varchar(300),
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deposit_accounts_details" CHECK (("deposit_accounts"."kind" = 'bank' and "deposit_accounts"."account_holder" is not null and num_nonnulls("deposit_accounts"."iban", "deposit_accounts"."account_number") = 1
      and ("deposit_accounts"."account_number" is null or ("deposit_accounts"."bic" is not null and "deposit_accounts"."bank_name" is not null))
      and "deposit_accounts"."asset" is null and "deposit_accounts"."wallet_address" is null and "deposit_accounts"."memo" is null)
    or ("deposit_accounts"."kind" = 'wallet' and "deposit_accounts"."asset" is not null and "deposit_accounts"."wallet_address" is not null
      and "deposit_accounts"."account_holder" is null and "deposit_accounts"."iban" is null and "deposit_accounts"."account_number" is null and "deposit_accounts"."bic" is null and "deposit_accounts"."bank_name" is null))
);
--> statement-breakpoint
ALTER TABLE "deposits" ADD COLUMN "deposit_account_id" uuid;--> statement-breakpoint
ALTER TABLE "deposit_accounts" ADD CONSTRAINT "deposit_accounts_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_deposit_account_id_deposit_accounts_id_fk" FOREIGN KEY ("deposit_account_id") REFERENCES "public"."deposit_accounts"("id") ON DELETE no action ON UPDATE no action;

-- Only the Next.js server may access these tables. No browser Data API grants.
ALTER TABLE public."deposit_accounts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."deposit_accounts" FROM PUBLIC, anon, authenticated;
