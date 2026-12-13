import { describe, expect, it } from "vitest";
import { suggestedPassword } from "./suggested-password";

describe("suggestedPassword", () => {
  it("is the investor ID plus a running number, long enough for the form's 10 characters", () => {
    expect(suggestedPassword("950001", 412)).toBe("9500010412");
    expect(suggestedPassword("96mm01", 2)).toBe("96MM010002");
    expect(suggestedPassword("950001", 412).length).toBeGreaterThanOrEqual(10);
  });

  it("keeps at least three digits for longer IDs and never cuts a large number", () => {
    expect(suggestedPassword("INV-0042", 7)).toBe("INV-0042007");
    expect(suggestedPassword("950001", 123456)).toBe("950001123456");
  });
});
