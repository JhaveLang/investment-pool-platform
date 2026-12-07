CREATE TABLE "payment_methods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"method" "payment_method" NOT NULL,
	"asset" varchar(24),
	"iban" varchar(34),
	"account_holder" varchar(120),
	"wallet_address" varchar(128),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_methods_destination" CHECK (num_nonnulls("payment_methods"."iban", "payment_methods"."wallet_address") = 1 and ("payment_methods"."method" = 'bank_transfer') = ("payment_methods"."iban" is not null) and ("payment_methods"."method" = 'bank_transfer') = ("payment_methods"."asset" is null))
);
--> statement-breakpoint
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_methods_account_iban_idx" ON "payment_methods" USING btree ("account_id","iban");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_methods_account_wallet_idx" ON "payment_methods" USING btree ("account_id","method","asset","wallet_address");--> statement-breakpoint
-- Carry over each investor's current monthly-instruction destination and earlier payout destinations (newest first,
-- rejected requests ignored), at most 3 SEPA accounts and 5 wallet or exchange addresses per account. Wallet payouts
-- from before coins were recorded have no asset and are skipped.
INSERT INTO "payment_methods" ("account_id", "method", "asset", "iban", "account_holder", "wallet_address", "created_at")
SELECT "account_id", "method", "asset", "iban", "account_holder", "wallet_address", "created_at" FROM (
  SELECT d.*, row_number() OVER (PARTITION BY d."account_id", (d."method" = 'bank_transfer') ORDER BY d."priority", d."created_at" DESC) AS n
  FROM (
    SELECT DISTINCT ON ("account_id", "method", coalesce("asset", ''), coalesce("iban", ''), coalesce("wallet_address", ''))
      "account_id", "method", "asset", "iban", "account_holder", "wallet_address", "created_at", "priority"
    FROM (
      SELECT p."account_id", p."method", p."asset", p."iban", p."account_holder", p."wallet_address", now() AS "created_at", 0 AS "priority"
      FROM "payout_plans" p
      UNION ALL
      SELECT w."account_id", w."method", w."asset", w."iban", w."account_holder", w."wallet_address", w."created_at", 1
      FROM "withdrawals" w WHERE w."status" <> 'rejected'
    ) s
    WHERE (s."method" = 'bank_transfer' AND s."iban" IS NOT NULL AND s."asset" IS NULL)
       OR (s."method" <> 'bank_transfer' AND s."asset" IS NOT NULL AND s."wallet_address" IS NOT NULL)
    ORDER BY "account_id", "method", coalesce("asset", ''), coalesce("iban", ''), coalesce("wallet_address", ''), "priority", "created_at" DESC
  ) d
) ranked
WHERE ("method" = 'bank_transfer' AND n <= 3) OR ("method" <> 'bank_transfer' AND n <= 5);


-- Only the Next.js server may access these tables. No browser Data API grants.
ALTER TABLE public."payment_methods" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."payment_methods" FROM PUBLIC, anon, authenticated;
