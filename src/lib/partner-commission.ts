/**
 * The direct partner's share, as the owner set it (11 December 2026): 15 % of the client's monthly returns, and 10 % of
 * a FIX pool's (Fixed Income) return when it matures.
 */
export const PARTNER_COMMISSION_PERCENT = {
  monthly_return: 15,
  promo_return: 10,
} as const;

/** FIX-pool commission is calculated by the software for maturities from this day on; earlier ones the team settles itself. */
export const FIX_POOL_COMMISSION_FROM = "2027-01-01";

type CommissionedReward = keyof typeof PARTNER_COMMISSION_PERCENT;

export function earnsPartnerCommission(entryType: string): entryType is CommissionedReward {
  return Object.hasOwn(PARTNER_COMMISSION_PERCENT, entryType);
}

/** Whether a reward booked on `bookedOn` (YYYY-MM-DD, Berlin) pays the partner a commission now. */
export function paysPartnerCommission(entryType: string, bookedOn: string): entryType is CommissionedReward {
  return earnsPartnerCommission(entryType) && (entryType !== "promo_return" || bookedOn >= FIX_POOL_COMMISSION_FROM);
}

/** Commission on one reward, rounded half up to the cent (as the team rounds); 0 for a non-positive amount or an entry that earns none. */
export function partnerCommissionCents(entryType: string, rewardCents: number): number {
  return splitPartnerCommission([{ entryType, amountCents: rewardCents }])[0];
}

/**
 * A partner's commission on rewards booked together (e.g. one month's returns of all their clients), the team's way:
 * the share of the total, rounded half up to the cent: 15 % of 10.03 € + 10.03 € is 3.01 €, not 1.50 € + 1.50 €.
 * Split over the rewards so each commission stays linked to its client's reward: each part rounded down, and the cents
 * left over go to the parts with the largest remainders. Rewards that earn nothing get 0.
 */
export function splitPartnerCommission(rewards: readonly { entryType: string; amountCents: number }[]): number[] {
  // Exact shares in hundredths of a cent (the percentages are whole numbers).
  const shares = rewards.map(({ entryType, amountCents }) =>
    amountCents > 0 && earnsPartnerCommission(entryType) ? amountCents * PARTNER_COMMISSION_PERCENT[entryType] : 0,
  );
  const target = Math.floor((shares.reduce((total, share) => total + share, 0) + 50) / 100);
  const parts = shares.map((share) => Math.floor(share / 100));
  let leftover = target - parts.reduce((total, part) => total + part, 0);
  const byRemainder = shares.map((share, index) => ({ index, remainder: share % 100 })).filter(({ remainder }) => remainder > 0)
    .sort((first, second) => second.remainder - first.remainder || first.index - second.index);
  for (const { index } of byRemainder) {
    if (leftover <= 0) break;
    parts[index] += 1;
    leftover -= 1;
  }
  return parts;
}
