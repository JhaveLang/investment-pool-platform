import "server-only";
import { incrementWindow, resetWindow } from "@/server/redis";

export type RateLimitRule = {
  limit: number;
  windowSeconds: number;
};

export const rateLimitRules = {
  registerPerIp: { limit: 5, windowSeconds: 60 * 60 },
  loginPerIp: { limit: 20, windowSeconds: 15 * 60 },
  /** Failed sign-ins per account (email and investor ID count together); a successful sign-in resets it. */
  loginPerAccount: { limit: 5, windowSeconds: 15 * 60 },
  passwordChangePerUser: { limit: 5, windowSeconds: 15 * 60 },
  /** "Passwort vergessen": links asked for from one address, and for one account (each new link replaces the last). */
  passwordResetRequestPerIp: { limit: 10, windowSeconds: 60 * 60 },
  passwordResetRequestPerAccount: { limit: 3, windowSeconds: 60 * 60 },
  passwordResetPerIp: { limit: 10, windowSeconds: 15 * 60 },
  /** Each payout-method change re-checks the password; room for setting up all 8 methods plus a few mistakes. */
  paymentMethodChangesPerUser: { limit: 10, windowSeconds: 15 * 60 },
  moneyMovementPerUser: { limit: 10, windowSeconds: 60 },
} satisfies Record<string, RateLimitRule>;

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

/**
 * Fixed-window counter in Redis. Fails open when Redis is unreachable so a cache
 * outage never locks investors out; PostgreSQL remains the source of truth.
 */
export async function consumeRateLimit(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
  const redisKey = `rate-limit:${key}`;
  try {
    const { count: requestCount, ttl: secondsUntilReset } = await incrementWindow(redisKey, rule.windowSeconds);
    if (requestCount <= rule.limit) {
      return { allowed: true };
    }
    return { allowed: false, retryAfterSeconds: Math.max(secondsUntilReset, 1) };
  } catch {
    console.error("[rate-limit] Redis unavailable, allowing request");
    return { allowed: true };
  }
}

/** Clears a limit's counter; best effort, like counting. */
export async function resetRateLimit(key: string): Promise<void> {
  try {
    await resetWindow(`rate-limit:${key}`);
  } catch {
    console.error("[rate-limit] Redis unavailable, counter not reset");
  }
}

/** Checks several limits (e.g. per IP and per email); the first exceeded one wins. */
export async function consumeRateLimits(
  checks: Array<{ key: string; rule: RateLimitRule }>,
): Promise<RateLimitResult> {
  for (const check of checks) {
    const result = await consumeRateLimit(check.key, check.rule);
    if (!result.allowed) {
      return result;
    }
  }
  return { allowed: true };
}
