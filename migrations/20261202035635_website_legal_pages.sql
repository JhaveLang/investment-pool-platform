CREATE TABLE "legal_pages" (
	"page" text PRIMARY KEY NOT NULL,
	"body_de" text DEFAULT '' NOT NULL,
	"body_en" text DEFAULT '' NOT NULL,
	"visible" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "legal_pages_supported" CHECK ("legal_pages"."page" in ('imprint', 'privacy')),
	CONSTRAINT "legal_pages_published_content" CHECK (not "legal_pages"."visible" or btrim("legal_pages"."body_de") <> '' or btrim("legal_pages"."body_en") <> '')
);--> statement-breakpoint
INSERT INTO "legal_pages" ("page") VALUES ('imprint'), ('privacy');

-- Only the Next.js server may access these tables. No browser Data API grants.
ALTER TABLE public."legal_pages" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."legal_pages" FROM PUBLIC, anon, authenticated;
