import { describe, expect, it } from "vitest";
import { ACCESS_PASSWORD_ALPHABET, GENERATED_PASSWORD_ALPHABET, generateAccessPassword, generatePassword } from "./generated-password";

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

describe("generateAccessPassword", () => {
  it("creates ten capital letters and digits, always both, without look-alikes", () => {
    const seen = new Set<string>();
    for (let index = 0; index < 500; index++) {
      const password = generateAccessPassword();
      expect(password).toMatch(/^[A-Z2-9]{10}$/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/\d/);
      expect(password).not.toMatch(/[01OI]/);
      seen.add(password);
    }
    expect(seen.size).toBe(500);
    expect(ACCESS_PASSWORD_ALPHABET).toHaveLength(32);
  });
});
