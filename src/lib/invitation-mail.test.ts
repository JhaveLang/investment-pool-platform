import { expect, it } from "vitest";
import { renderTemplate, templateProblems } from "./email-template";
import { INVITATION_SUBJECT, INVITATION_TEMPLATE_BODY, SAMPLE_TEMPLATE_VALUES } from "./invitation-mail";

// The owner's template of 11 December 2026, word for word (blank lines without the trailing spaces of the email
// client), with the dates fixed at 11.12.2026 / 16.12.26 as the team decided. Only name, ID and password change.
const TEMPLATE = `Hallo Max,

wir werden ab dem 11.12.2026 unser System modernisieren und unseren Investoren einen bequemen
Online Zugang bereitstellen. Diese Email geht bis zum 16.12.26 an jeden Investor.
.
Hier die Zugangsdaten:
Login-Seite:      https:// poolkonto .com (ohne Leerzeichen)
Zugangsdaten: LOGIN Name ist deine bisherige ID: 01AB02
Das Passwort lautet:  01AB02123 (Große Buchstaben und Zahlen)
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

it("is the owner's template word for word, with only name, ID and password filled in", () => {
  expect(INVITATION_SUBJECT).toBe("Umstellung unserer Kontoauszüge auf Online Zugang");
  expect(renderTemplate({ subject: INVITATION_SUBJECT, body: INVITATION_TEMPLATE_BODY }, SAMPLE_TEMPLATE_VALUES).text).toBe(TEMPLATE);
  expect(templateProblems(INVITATION_SUBJECT, INVITATION_TEMPLATE_BODY)).toEqual([]);
});

it("puts each investor's own details in, nothing else changes", () => {
  const { text } = renderTemplate({ subject: INVITATION_SUBJECT, body: INVITATION_TEMPLATE_BODY }, { name: "Sabine W.", investorCode: "12SW03", password: "12SW03047" });
  expect(text).toBe(TEMPLATE.replace("Hallo Max,", "Hallo Sabine W.,").replace("ID: 01AB02", "ID: 12SW03").replace("lautet:  01AB02123", "lautet:  12SW03047"));
});
