CREATE TABLE "email_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"subject" varchar(200) NOT NULL,
	"body" text NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_templates_one_active" ON "email_templates" USING btree ("active") WHERE "email_templates"."active";
--> statement-breakpoint
-- The owner's go-live email of 11 December 2026, word for word, as the first and active template.
INSERT INTO "email_templates" ("name", "subject", "body", "active") VALUES (
	'Online-Zugang · Vorlage vom 11.12.2026',
	$$Umstellung unserer Kontoauszüge auf Online Zugang$$,
	$$Hallo [Name],

wir werden ab dem 11.12.2026 unser System modernisieren und unseren Investoren einen bequemen
Online Zugang bereitstellen. Diese Email geht bis zum 16.12.26 an jeden Investor.
.
Hier die Zugangsdaten:
Login-Seite:      https:// poolkonto .com (ohne Leerzeichen)
Zugangsdaten: LOGIN Name ist deine bisherige ID: [ID]
Das Passwort lautet:  [Passwort] (Große Buchstaben und Zahlen)
Das Passwort kann von jedem Investor nach dem ersten Login selbst geändert werden.

Welche Vorteile ergeben sich hieraus?

Kontoauszug jederzeit von jedem Endgerät einsehbar, nur mit Online ID und Passwort.
Einzahlungen und Auszahlungen können direkt online beantragt werden, und bei einem bestätigten Zahlungseingang
sind diese mit 1 Klick im System und es muss nicht zusätzlich manuell bestätigt werden.

Bei Einzahlungen und Auszahlungen sind die Möglichkeiten direkt Online dargestellt ohne das der Support antworten muß.
Je dach Art der Einzahlung werden die betreffenden Daten sofort zur Verfügung gestellt oder kommen online per Email.

Es sind im Backoffice dann auch kurze Erklärungen zu finden wie etwas funktioniert, es soll ja auch alles einfach bleiben.

Kunden welche bereits eine Auszahlung bekommen oder ab 01.12.26 beantragt haben möchten diese bitte nochmals im neuen
Dashbord manuell eingeben, da wir künftig nicht mehr manuell die Auszahlungen und Daten übertragen.
So müssen wir zur Auszahlung quasi nur noch ein oder zwei Klicks machen und die Wartezeiten werden sich hierdurch verkürzen.

Bei Fragen gibt es dann künftig ein Team Abrechnung und auch der Support wie bisher.

Liebe Grüsse
Team Bitcoin Magazin Pool
$$,
	true
);

-- Only the Next.js server may access this table. No browser Data API grants.
ALTER TABLE public."email_templates" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."email_templates" FROM PUBLIC, anon, authenticated;
