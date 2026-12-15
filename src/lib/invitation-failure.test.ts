import { describe, expect, it } from "vitest";
import { invitationFailure } from "./invitation-failure";

describe("invitationFailure", () => {
  it("reads the code the sender stored", () => {
    expect(invitationFailure("Versand fehlgeschlagen (ETIMEDOUT)")).toBe("timeout");
    expect(invitationFailure("Versand fehlgeschlagen (ECONNECTION)")).toBe("connection");
    expect(invitationFailure("Versand fehlgeschlagen (REJECTED)")).toBe("rejected");
    expect(invitationFailure("Versand fehlgeschlagen (EAUTH)")).toBe("login");
  });

  it("keeps anything else as other", () => {
    expect(invitationFailure("Versand fehlgeschlagen (SMTP_ERROR)")).toBe("other");
    expect(invitationFailure("Keine E-Mail-Adresse")).toBe("other");
    expect(invitationFailure(null)).toBe("other");
  });
});
