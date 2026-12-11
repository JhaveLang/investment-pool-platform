import { addDays, type IsoDate } from "./calendar";

/** At most this many go-live emails a day: more from one mailbox at once lands in spam (and brings more replies than the team can answer). */
export const INVITATION_DAILY_LIMIT = 90;

export type InvitationMailInput = {
  name: string;
  investorCode: string;
  password: string;
  /** The day the first group of emails went out (the start of the switch-over). */
  startsOn: IsoDate;
  /** By when every investor has the email. */
  endsOn: IsoDate;
};

/** "2026-12-11" → "11.12.2026" */
function germanDate(date: IsoDate): string {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
}

/** "2026-12-15" → "15.12.26", as the team writes the end date */
function germanShortDate(date: IsoDate): string {
  return germanDate(date).replace(/\d\d(\d\d)$/, "$1");
}

/**
 * By when the last email goes out at `limit` a day, counting today's whole group (`leftFromToday`: not yet sent plus
 * sent today), and one spare day. Stays the same all day while sending, and moves on if a day is skipped. 330 emails
 * from 11 December, 90 a day: 15 December.
 */
export function invitationsEndOn(today: IsoDate, leftFromToday: number, limit: number): IsoDate {
  return addDays(today, Math.ceil(Math.max(0, leftFromToday) / limit));
}

export const INVITATION_SUBJECT = "Umstellung unserer Kontoauszüge auf Online Zugang";

/**
 * The go-live email in the team's own words, with the investor's name, ID and first password filled in. Plain text and
 * the address written with spaces, so spam filters don't take it for a phishing link.
 */
export function invitationMailText({ name, investorCode, password, startsOn, endsOn }: InvitationMailInput): string {
  return `Hallo ${name},

wir werden ab dem ${germanDate(startsOn)} unser System modernisieren und unseren Investoren einen bequemen
Online Zugang bereitstellen. Diese Email geht bis zum ${germanShortDate(endsOn)} an jeden Investor.

Hier die Zugangsdaten:
Login-Seite:      https:// poolkonto .com (ohne Leerzeichen)
Zugangsdaten: LOGIN Name ist deine bisherige ID: ${investorCode}
Das Passwort lautet:  ${password} (Große Buchstaben und Zahlen)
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
}
