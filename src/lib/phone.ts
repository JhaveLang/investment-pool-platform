/**
 * A phone number with the country code (owner's request, 23 December 2026: so an investor can be reached when their
 * email bounces). Accepts "+49 177 1234567", "0049 177/123 45-67" and the like; returns it with "+" and single spaces
 * between the groups the investor typed, or null when it isn't an international number of 7 to 15 digits.
 */
export function normalizePhone(input: string): string | null {
  const value = input.trim().replace(/^00/, "+");
  if (!/^\+[0-9 ()/.-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15 || digits.startsWith("0")) return null;
  return "+" + value.slice(1).replace(/[()/.-]/g, " ").trim().split(/\s+/).join(" ");
}
