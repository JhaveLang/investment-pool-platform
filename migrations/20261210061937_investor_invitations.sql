CREATE TABLE "investor_invitations" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"credentials_created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sending_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"sent_to" varchar(255),
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" varchar(120)
);
--> statement-breakpoint
ALTER TABLE "investor_invitations" ADD CONSTRAINT "investor_invitations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "investor_invitations_sent_at_idx" ON "investor_invitations" USING btree ("sent_at");

-- Only the Next.js server may access this table. No browser Data API grants.
ALTER TABLE public."investor_invitations" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."investor_invitations" FROM PUBLIC, anon, authenticated;
