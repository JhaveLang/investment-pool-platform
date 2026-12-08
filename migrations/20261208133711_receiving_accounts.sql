CREATE TABLE "receiving_accounts" (
	"channel" varchar(24) PRIMARY KEY NOT NULL,
	"account_holder" varchar(120),
	"iban" varchar(34),
	"bic" varchar(11),
	"bank_name" varchar(120),
	"wallet_address" varchar(128),
	"memo" varchar(64),
	"updated_by_user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receiving_accounts_destination" CHECK (("receiving_accounts"."channel" = 'bank') = ("receiving_accounts"."iban" is not null) and ("receiving_accounts"."channel" = 'bank') = ("receiving_accounts"."account_holder" is not null) and ("receiving_accounts"."channel" = 'bank') <> ("receiving_accounts"."wallet_address" is not null))
);
--> statement-breakpoint
ALTER TABLE "receiving_accounts" ADD CONSTRAINT "receiving_accounts_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;

-- Only the Next.js server may access these tables. No browser Data API grants.
ALTER TABLE public."receiving_accounts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."receiving_accounts" FROM PUBLIC, anon, authenticated;
