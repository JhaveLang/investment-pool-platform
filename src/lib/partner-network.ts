import { INVESTOR_CODE_PATTERN } from "./investor-code";

/** An investor as the partner views need them: who they are, their money, and who brought them in. */
export type NetworkInvestor = {
  accountId: string;
  userId: string;
  name: string;
  code: string | null;
  balanceCents: number;
  partnerAccountId: string | null;
};

/** Commission one partner earned on one client in one month (positive, or negative for a correction). */
export type ClientCommission = { partnerAccountId: string; clientAccountId: string; month: string; cents: number };

/** One partner in the admin's partner window, with their own partners underneath. */
export type PartnerTreeNode = {
  userId: string;
  /** The partner link this row shows: this account is the client of `partnerAccountId` (the row above). */
  accountId: string;
  partnerAccountId: string;
  name: string;
  code: string | null;
  balanceCents: number;
  /** Commission this partner has earned the investor above them, all months. */
  commissionCents: number;
  /** The investor themself ("rewards for the Own Invest"): shown, never opened further. */
  isSelf: boolean;
  children: PartnerTreeNode[];
};

const commissionKey = (partnerAccountId: string, clientAccountId: string) => `${partnerAccountId}|${clientAccountId}`;

/** All-time commission per partner and client, from the month rows. */
export function commissionTotals(rows: readonly ClientCommission[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = commissionKey(row.partnerAccountId, row.clientAccountId);
    totals.set(key, (totals.get(key) ?? 0) + row.cents);
  }
  return totals;
}

/**
 * The partners of `rootAccountId`, each with their own partners, as deep as the links go. An investor who is their own
 * partner appears once, marked, and is not opened again; a visited set stops any other loop.
 */
export function buildPartnerTree(
  rootAccountId: string,
  investors: readonly NetworkInvestor[],
  totals: ReadonlyMap<string, number>,
): PartnerTreeNode[] {
  const clientsOf = Map.groupBy(investors, (investor) => investor.partnerAccountId);
  const visited = new Set<string>([rootAccountId]);
  const build = (partnerAccountId: string): PartnerTreeNode[] =>
    (clientsOf.get(partnerAccountId) ?? []).flatMap((client) => {
      const isSelf = client.accountId === partnerAccountId;
      if (!isSelf && visited.has(client.accountId)) return [];
      if (!isSelf) visited.add(client.accountId);
      return [{
        userId: client.userId,
        accountId: client.accountId,
        partnerAccountId,
        name: client.name,
        code: client.code,
        balanceCents: client.balanceCents,
        commissionCents: totals.get(commissionKey(partnerAccountId, client.accountId)) ?? 0,
        isSelf,
        children: isSelf ? [] : build(client.accountId),
      }];
    });
  return build(rootAccountId);
}

/** Number of partners in a tree, all levels. */
export function countPartners(nodes: readonly PartnerTreeNode[]): number {
  return nodes.reduce((sum, node) => sum + 1 + countPartners(node.children), 0);
}

/**
 * A partner's name as another investor may see it. A name that is really an investor ID (some imported accounts carry
 * only their ID) would reveal a login name, so it is hidden (null).
 */
export function partnerDisplayName(name: string): string | null {
  const trimmed = name.trim();
  return !trimmed || INVESTOR_CODE_PATTERN.test(trimmed) ? null : trimmed;
}

/** One row of an investor's own partner list for a month. */
export type PartnerMonthRow = {
  clientAccountId: string;
  /** Display name, or null when hidden (see `partnerDisplayName`). */
  name: string | null;
  isSelf: boolean;
  /** The partner's booked monthly return in that month, if one is booked. */
  returnCents: number | null;
  /** The commission earned on this partner in that month (net of corrections), if any. */
  commissionCents: number | null;
};

/** Months whose commission does not net to zero (a fully corrected month is left out), newest first ("2026-11"). */
export function commissionMonths(rows: readonly ClientCommission[]): string[] {
  const net = new Map<string, number>();
  for (const row of rows) net.set(row.month, (net.get(row.month) ?? 0) + row.cents);
  return [...net].filter(([, cents]) => cents !== 0).map(([month]) => month).sort().reverse();
}

/**
 * The investor's partner list for one month: every current partner, plus anyone who still earned them commission that
 * month. Highest commission first, then by name.
 */
export function buildPartnerMonth(input: {
  accountId: string;
  month: string;
  partners: readonly { accountId: string; name: string }[];
  commissions: readonly ClientCommission[];
  returns: readonly { clientAccountId: string; month: string; cents: number }[];
  formerNames: ReadonlyMap<string, string>;
}): PartnerMonthRow[] {
  const commission = new Map<string, number>();
  for (const row of input.commissions) {
    if (row.month === input.month) commission.set(row.clientAccountId, (commission.get(row.clientAccountId) ?? 0) + row.cents);
  }
  const returnOf = new Map(input.returns.filter((row) => row.month === input.month).map((row) => [row.clientAccountId, row.cents]));
  const names = new Map<string, string>(input.formerNames);
  for (const partner of input.partners) names.set(partner.accountId, partner.name);
  const ids = new Set(input.partners.map((partner) => partner.accountId));
  for (const [clientAccountId, cents] of commission) if (cents !== 0) ids.add(clientAccountId);

  return [...ids].map((clientAccountId) => ({
    clientAccountId,
    name: partnerDisplayName(names.get(clientAccountId) ?? ""),
    isSelf: clientAccountId === input.accountId,
    returnCents: returnOf.get(clientAccountId) ?? null,
    commissionCents: commission.has(clientAccountId) ? commission.get(clientAccountId)! : null,
  })).sort((left, right) =>
    (right.commissionCents ?? 0) - (left.commissionCents ?? 0) || (left.name ?? "￿").localeCompare(right.name ?? "￿", "de"));
}
