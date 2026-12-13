/** The form's minimum password length (see `newPasswordSchema`). */
export const SUGGESTED_PASSWORD_MIN_LENGTH = 10;

/**
 * The password the "Neuer Anleger" form suggests, in the team's pattern for first passwords: the investor ID followed
 * by a running number (like the go-live passwords, e.g. 96MM01002). The number gets as many digits as it takes to reach
 * the minimum length, so 950001 with number 412 becomes 9500010412; capital letters and digits only.
 */
export function suggestedPassword(investorCode: string, runningNumber: number, minLength = SUGGESTED_PASSWORD_MIN_LENGTH): string {
  const code = investorCode.trim().toUpperCase();
  return code + String(runningNumber).padStart(Math.max(3, minLength - code.length), "0");
}
