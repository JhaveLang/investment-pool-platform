/** The direct partner earns the same share of monthly rewards and fixed-pool rewards at maturity. */
const DIRECT_PARTNER_PERCENT = 15;
export const PARTNER_COMMISSION_PERCENT = {
  monthly_return: DIRECT_PARTNER_PERCENT,
  promo_return: DIRECT_PARTNER_PERCENT,
} as const;

type CommissionedReward = keyof typeof PARTNER_COMMISSION_PERCENT;

export function earnsPartnerCommission(entryType: string): entryType is CommissionedReward {
  return Object.hasOwn(PARTNER_COMMISSION_PERCENT, entryType);
}

/** Commission on one reward, rounded down to the cent; 0 for a non-positive amount or an entry that earns none. */
export function partnerCommissionCents(entryType: string, rewardCents: number): number {
  if (rewardCents <= 0 || !earnsPartnerCommission(entryType)) return 0;
  return Math.floor((rewardCents * PARTNER_COMMISSION_PERCENT[entryType]) / 100);
}
