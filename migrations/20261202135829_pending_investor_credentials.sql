ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_admin_credentials" CHECK ("users"."role" <> 'admin' OR ("users"."email" IS NOT NULL AND "users"."password_hash" IS NOT NULL));