-- Days after an investor's latest deposit before they can book a Fix-Pool (owner's rule, 18 December 2026: 5 days),
-- editable on the admin pool settings.
ALTER TABLE "pool_settings" ADD COLUMN "fix_pool_wait_days" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "pool_settings" ADD CONSTRAINT "pool_settings_fix_pool_wait_days" CHECK ("pool_settings"."fix_pool_wait_days" between 0 and 60);