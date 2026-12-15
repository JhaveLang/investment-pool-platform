/** Why a go-live email failed, from the stored error ("Versand fehlgeschlagen (ETIMEDOUT)"), for the admin's list. */
export type InvitationFailure = "timeout" | "connection" | "rejected" | "login" | "other";

const FAILURES: Record<string, InvitationFailure> = {
  ETIMEDOUT: "timeout",
  ECONNECTION: "connection",
  ECONNRESET: "connection",
  ESOCKET: "connection",
  EDNS: "connection",
  REJECTED: "rejected",
  EENVELOPE: "rejected",
  EAUTH: "login",
};

/** The kind of failure; "other" for anything unknown (the stored text is then shown as it is). */
export function invitationFailure(lastError: string | null): InvitationFailure {
  const code = lastError?.match(/\(([A-Z_]+)\)\s*$/)?.[1];
  return (code && FAILURES[code]) || "other";
}

/** A connection problem passes; after this many failed tries the address itself is the likely cause. */
export const SUSPECT_ADDRESS_AFTER = 2;
