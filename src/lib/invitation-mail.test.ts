import { expect, it } from "vitest";
import { INVITATION_DAILY_LIMIT, INVITATION_SUBJECT, invitationMailText, invitationsEndOn } from "./invitation-mail";

it("fills the investor's name, ID and password into the team's text", () => {
  const text = invitationMailText({ name: "Max M.", investorCode: "01AB02", password: "K7RM4QX9TP", startsOn: "2026-12-11", endsOn: "2026-12-15" });
  expect(text).toContain("wir werden ab dem 11.12.2026 unser System modernisieren");
  expect(text).toContain("Diese Email geht bis zum 15.12.26 an jeden Investor.");
  expect(text.startsWith("Hallo Max M.,\n")).toBe(true);
  expect(text).toContain("LOGIN Name ist deine bisherige ID: 01AB02\n");
  expect(text).toContain("Das Passwort lautet:  K7RM4QX9TP (Große Buchstaben und Zahlen)\nDas Passwort kann von jedem Investor nach dem ersten Login selbst geändert werden.");
  expect(text).toContain("Je dach Art der Einzahlung werden die betreffenden Daten sofort zur Verfügung gestellt oder kommen online per Email.");
  // The address stays broken up, so spam filters don't see a link.
  expect(text).toContain("https:// poolkonto .com (ohne Leerzeichen)");
  expect(text).not.toMatch(/https:\/\/poolkonto\.com/);
  expect(text.trimEnd().endsWith("Team Bitcoin Magazin Pool")).toBe(true);
  expect(INVITATION_SUBJECT).toBe("Umstellung unserer Kontoauszüge auf Online Zugang");
  expect(INVITATION_DAILY_LIMIT).toBe(90);
});

it("dates the last email by the daily limit and keeps that date all day while sending", () => {
  // 330 emails from 11 December at 90 a day, as the team planned: done by the 15th.
  expect(invitationsEndOn("2026-12-11", 330, 90)).toBe("2026-12-15");
  // Next days, counting today's whole group (not yet sent plus sent today): still the 15th.
  expect(invitationsEndOn("2026-12-12", 240, 90)).toBe("2026-12-15");
  expect(invitationsEndOn("2026-12-14", 60, 90)).toBe("2026-12-15");
  // A skipped day moves the date on, so later emails don't promise a day that has passed.
  expect(invitationsEndOn("2026-12-14", 150, 90)).toBe("2026-12-16");
  expect(invitationsEndOn("2026-12-31", 30, 90)).toBe("2027-01-01");
});
