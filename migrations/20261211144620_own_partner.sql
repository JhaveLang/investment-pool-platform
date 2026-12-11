-- An investor may be their own partner: they then earn the Partner-Provision on their own investment
-- ("rewards for the Own Invest" in the owner's client list, 11 December 2026).
ALTER TABLE "referrals" DROP CONSTRAINT IF EXISTS "referral_distinct";
