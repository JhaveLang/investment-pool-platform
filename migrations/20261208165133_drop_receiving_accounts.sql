-- Carry over any receiving accounts (one per channel) into the managed deposit account list before the old table goes.
INSERT INTO "deposit_accounts" ("kind", "label", "account_holder", "iban", "bic", "bank_name", "asset", "wallet_address", "memo", "sort_order", "updated_by_user_id", "updated_at")
SELECT
  CASE WHEN "channel" = 'bank' THEN 'bank' ELSE 'wallet' END,
  CASE WHEN "channel" = 'bank' THEN 'Bankkonto (SEPA)' ELSE "channel" END,
  "account_holder", "iban", "bic", "bank_name",
  CASE WHEN "channel" = 'bank' THEN NULL ELSE "channel" END,
  "wallet_address", "memo",
  CASE WHEN "channel" = 'bank' THEN 0 ELSE 10 END,
  "updated_by_user_id", "updated_at"
FROM "receiving_accounts";--> statement-breakpoint
DROP TABLE "receiving_accounts" CASCADE;
