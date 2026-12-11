import { expect, it } from "vitest";
import { fillPlaceholders, normalizeTemplateText, renderTemplate, templateProblems } from "./email-template";

const values = { name: "Max M.", investorCode: "01AB02", password: "01AB02123" };

it("fills every placeholder, in subject and text, as often as it appears", () => {
  expect(renderTemplate({ subject: "Zugang für [Name]", body: "Hallo [Name],\nID: [ID]\nPasswort: [Passwort]\nNochmal: [ID]" }, values))
    .toEqual({ subject: "Zugang für Max M.", text: "Hallo Max M.,\nID: 01AB02\nPasswort: 01AB02123\nNochmal: 01AB02" });
});

it("doesn't fill in a placeholder that is part of a value", () => {
  expect(fillPlaceholders("[Name] / [ID]", { ...values, name: "A [ID] B" })).toBe("A [ID] B / 01AB02");
});

it("stores the browser's line ends as plain ones", () => {
  expect(normalizeTemplateText("a\r\nb\rc\n")).toBe("a\nb\nc\n");
});

it("requires ID and password, and flags unknown bracketed words", () => {
  expect(templateProblems("Betreff", "Hallo [Name], ID: [ID], Passwort: [Passwort]")).toEqual([]);
  expect(templateProblems("Betreff", "Hallo [Name]")).toEqual([{ kind: "missing", placeholders: ["[ID]", "[Passwort]"] }]);
  expect(templateProblems("Betreff", "ID: [ID] Passwort: [Pasword]")).toEqual([
    { kind: "unknown", token: "[Pasword]" },
    { kind: "missing", placeholders: ["[Passwort]"] },
  ]);
  expect(templateProblems("[Betreff]", "ID: [ID] Passwort: [Pasword] [Passwort]")).toEqual([
    { kind: "unknown", token: "[Betreff]" },
    { kind: "unknown", token: "[Pasword]" },
  ]);
});
