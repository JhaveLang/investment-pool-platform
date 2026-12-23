-- Phone number with country code, asked at registration so an investor can be reached when an email bounces (owner, 23.12.2026).
ALTER TABLE "users" ADD COLUMN "phone" varchar(32);