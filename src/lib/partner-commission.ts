/**
 * Share of a client's positive return credited to their direct partner: 15 % of standard-pool monthly returns,
 * 10 % of Fixed Incomes (FIX) returns, which are booked at maturity.
 */
export const PARTNER_COMMISSION_PERCENT = { monthly_return: 15, promo_return: 10 } as const;

type CommissionedReward = keyof typeof PARTNER_COMMISSION_PERCENT;

export function earnsPartnerCommission(entryType: string): entryType is CommissionedReward {
  return Object.hasOwn(PARTNER_COMMISSION_PERCENT, entryType);
}

/** Commission on one reward, rounded down to the cent; 0 for a non-positive amount or an entry that earns none. */
export function partnerCommissionCents(entryType: string, rewardCents: number): number {
  if (rewardCents <= 0 || !earnsPartnerCommission(entryType)) return 0;
  return Math.floor((rewardCents * PARTNER_COMMISSION_PERCENT[entryType]) / 100);
}
