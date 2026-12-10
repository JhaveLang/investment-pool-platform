import { randomInt } from "node:crypto";

/** Letters and digits that can't be mixed up when read out or copied by hand: no 0/O, 1/l/I. */
export const GENERATED_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/**
 * A random starting password the admin hands to an investor, e.g. `Kx7m-Pq3t-Wz9r`: three groups of four characters
 * (about 69 bits of entropy) from a cryptographically secure source. An issued password is available to admins until sign-in.
 */
export function generatePassword(groups = 3, groupLength = 4): string {
  return Array.from({ length: groups }, () =>
    Array.from({ length: groupLength }, () => GENERATED_PASSWORD_ALPHABET[randomInt(GENERATED_PASSWORD_ALPHABET.length)]).join(""),
  ).join("-");
}

/**
 * The first password in the go-live email, as the team chose it: the investor ID followed by a running number of at
 * least three digits, e.g. `01AB02000`, `01AB03001`. Capital letters and digits only, as the email says.
 */
export function accessPassword(investorCode: string, runningNumber: number): string {
  return `${investorCode.toUpperCase()}${String(runningNumber).padStart(3, "0")}`;
}
