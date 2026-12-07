import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { issueStarter, openStarter, readStarter, sealStarter } from "./password-handoff";

const key = randomBytes(32).toString("hex");
const investor = { userId: "owner", passwordHash: "current salted hash" };
const password = "test-only-password";

describe("issued password encryption", () => {
  it("persists between admin sessions but never stores plaintext", () => {
    const value = sealStarter(investor, password, key);
    expect(value).not.toContain(password);
    expect(value).not.toBe(sealStarter(investor, password, key));
    expect(openStarter(investor, value, key)).toBe(password);
  });
  it("binds every record to its investor, exact stored hash and server key", () => {
    const value = sealStarter(investor, password, key);
    expect(openStarter({ ...investor, userId: "other" }, value, key)).toBeNull();
    expect(openStarter({ ...investor, passwordHash: "replaced" }, value, key)).toBeNull();
    expect(openStarter(investor, value, randomBytes(32).toString("hex"))).toBeNull();
  });
  it("rejects tampering and refuses missing or invalid keys", () => {
    const value = sealStarter(investor, password, key);
    for (const bad of ["", "abc", value.slice(1), value.slice(0, -6) + "000000"]) {
      expect(openStarter(investor, bad, key)).toBeNull();
    }
    expect(() => sealStarter(investor, password, "")).toThrow();
    expect(() => sealStarter(investor, password, "x".repeat(64))).toThrow();
  });
});

it("supports a second import without exposing or replacing the first key", () => {
  const next = randomBytes(32).toString("hex");
  const keys = { current: next, original: key };
  const original = sealStarter(investor, password, key);
  const added = issueStarter(investor, password, keys);
  expect(added).toMatch(/^v2\./);
  expect(readStarter(investor, original, keys)).toBe(password);
  expect(readStarter(investor, added!, keys)).toBe(password);
  expect(readStarter(investor, added!, { original: key })).toBeNull();
  expect(readStarter(investor, added!.slice(3), keys)).toBeNull();
  expect(readStarter(investor, "v3." + original, keys)).toBeNull();
  expect(issueStarter(investor, password, {})).toBeNull();
});
