/** At most this many go-live emails a day: more from one mailbox at once lands in spam (and brings more replies than the team can answer). */
export const INVITATION_DAILY_LIMIT = 90;

export const INVITATION_SUBJECT = "Umstellung unserer Kontoauszüge auf Online Zugang";

/**
 * The go-live email exactly as the owner wrote it (11 December 2026), line for line, with the placeholders the system
 * fills in for each investor in place of his example "Max", "01AB02" and "01AB02123", and the dates fixed as the team
 * chose. It is the first template in the database (migration 0043); the team edits it in the admin from there. Plain
 * text, and the address written with spaces so spam filters don't take it for a phishing link.
 */
export const INVITATION_TEMPLATE_BODY = `Hallo [Name],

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
`;

/** The owner's example values, used for the preview and the test email to the admin. */
export const SAMPLE_TEMPLATE_VALUES = { name: "Max", investorCode: "01AB02", password: "01AB02123" };
