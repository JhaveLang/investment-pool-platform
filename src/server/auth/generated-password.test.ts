import { describe, expect, it } from "vitest";
import { GENERATED_PASSWORD_ALPHABET, accessPassword, generatePassword } from "./generated-password";

describe("generatePassword", () => {
  it("returns three groups of four unambiguous characters", () => {
    const password = generatePassword();
    expect(password).toMatch(/^[A-HJ-NP-Za-km-np-z2-9]{4}-[A-HJ-NP-Za-km-np-z2-9]{4}-[A-HJ-NP-Za-km-np-z2-9]{4}$/);
    expect(password).toHaveLength(14);
  });

  it("meets the 10-character minimum for new passwords", () => {
    expect(generatePassword().length).toBeGreaterThanOrEqual(10);
  });

  it("never uses characters that are easy to confuse", () => {
    for (const ambiguous of "0O1lI") expect(GENERATED_PASSWORD_ALPHABET).not.toContain(ambiguous);
    const sample = Array.from({ length: 200 }, () => generatePassword()).join("");
    expect(sample).not.toMatch(/[0O1lI]/);
  });

  it("produces a different password each time", () => {
    const passwords = new Set(Array.from({ length: 500 }, () => generatePassword()));
    expect(passwords.size).toBe(500);
  });
});

describe("accessPassword", () => {
  it("is the investor ID followed by a three-digit running number", () => {
    expect(accessPassword("01AB02", 0)).toBe("01AB02000");
    expect(accessPassword("01ab03", 1)).toBe("01AB03001");
    expect(accessPassword("09MK04", 123)).toBe("09MK04123");
    expect(accessPassword("09MK04", 1000)).toBe("09MK041000");
  });
});
