-- Full name of the person whose bank account or wallet sends a deposit (owner's rule, 18 December 2026). Older deposits
-- have none.
ALTER TABLE "deposits" ADD COLUMN "payer_name" varchar(120);
