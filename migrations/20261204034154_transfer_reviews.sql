CREATE TABLE "transfer_reviews" (
	"sender_user_id" uuid PRIMARY KEY NOT NULL,
	"review_id" uuid NOT NULL,
	"recipient_account_id" uuid NOT NULL,
	"recipient_code" varchar(20) NOT NULL,
	"masked_name" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"remaining_cents" bigint NOT NULL,
	"can_email_both" boolean NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transfer_reviews" ADD CONSTRAINT "transfer_reviews_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfer_reviews" ADD CONSTRAINT "transfer_reviews_recipient_account_id_accounts_id_fk" FOREIGN KEY ("recipient_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;

-- Only the Next.js server may access these tables. No browser Data API grants.
ALTER TABLE public."transfer_reviews" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."transfer_reviews" FROM PUBLIC, anon, authenticated;
