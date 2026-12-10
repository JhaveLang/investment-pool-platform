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

/** Capital letters and digits only, as the go-live email promises ("Große Buchstaben und Zahlen"); no 0/O or 1/I. */
export const ACCESS_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * A random first password for the go-live email, e.g. `K7RM4QX9TP`: ten characters (50 bits) from a cryptographically
 * secure source, always with both letters and digits, and no separators so it can be typed as one word.
 */
export function generateAccessPassword(length = 10): string {
  for (;;) {
    const password = Array.from({ length }, () => ACCESS_PASSWORD_ALPHABET[randomInt(ACCESS_PASSWORD_ALPHABET.length)]).join("");
    if (/[A-Z]/.test(password) && /\d/.test(password)) return password;
  }
}
