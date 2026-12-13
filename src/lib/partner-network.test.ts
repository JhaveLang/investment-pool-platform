import { describe, expect, it } from "vitest";
import {
  buildPartnerMonth, buildPartnerTree, commissionMonths, commissionTotals, countPartners, partnerDisplayName,
  type ClientCommission, type NetworkInvestor,
} from "./partner-network";

const investor = (accountId: string, partnerAccountId: string | null, balanceCents = 100_00): NetworkInvestor =>
  ({ accountId, userId: `u-${accountId}`, name: `Name ${accountId}`, code: accountId.toUpperCase(), balanceCents, partnerAccountId });

describe("buildPartnerTree", () => {
  it("nests partners of partners with balance and the commission they earned the investor above", () => {
    const investors = [investor("alex", null), investor("dirk", "alex", 500_00), investor("ruediger", "dirk"), investor("michael", "ruediger")];
    const totals = commissionTotals([
      { partnerAccountId: "alex", clientAccountId: "dirk", month: "2026-11", cents: 12_50 },
      { partnerAccountId: "alex", clientAccountId: "dirk", month: "2026-12", cents: 3_00 },
      { partnerAccountId: "dirk", clientAccountId: "ruediger", month: "2026-11", cents: 1_00 },
    ]);
    const tree = buildPartnerTree("alex", investors, totals);
    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ code: "DIRK", balanceCents: 500_00, commissionCents: 15_50, isSelf: false });
    expect(tree[0].children[0]).toMatchObject({ code: "RUEDIGER", commissionCents: 1_00 });
    expect(tree[0].children[0].children[0]).toMatchObject({ code: "MICHAEL", commissionCents: 0, children: [] });
    // Each row names the link it shows, so it can be removed: Michael is Rüdiger's partner.
    expect(tree[0].children[0].children[0]).toMatchObject({ accountId: "michael", partnerAccountId: "ruediger" });
    expect(countPartners(tree)).toBe(3);
  });

  it("shows an investor who is their own partner once, without opening them again", () => {
    const investors = [investor("kerstin", "kerstin")];
    const tree = buildPartnerTree("kerstin", investors, new Map());
    expect(tree).toEqual([expect.objectContaining({ code: "KERSTIN", isSelf: true, children: [] })]);
  });

  it("stops at a loop instead of running forever", () => {
    const investors = [investor("a", "b"), investor("b", "a")];
    const tree = buildPartnerTree("a", investors, new Map());
    expect(countPartners(tree)).toBe(1);
    expect(tree[0].code).toBe("B");
  });
});

describe("partnerDisplayName", () => {
  it("hides a name that is really an investor ID, so no login name is shown to other investors", () => {
    expect(partnerDisplayName("93MK03")).toBeNull();
    expect(partnerDisplayName("Jan B.")).toBe("Jan B.");
    expect(partnerDisplayName("  ")).toBeNull();
  });
});

describe("buildPartnerMonth", () => {
  const commissions: ClientCommission[] = [
    { partnerAccountId: "roman", clientAccountId: "klaus", month: "2026-11", cents: 314_70 },
    { partnerAccountId: "roman", clientAccountId: "sven", month: "2026-11", cents: 13_05 },
    { partnerAccountId: "roman", clientAccountId: "gone", month: "2026-11", cents: 5_00 },
    { partnerAccountId: "roman", clientAccountId: "moved", month: "2026-11", cents: 0 },
    { partnerAccountId: "roman", clientAccountId: "sven", month: "2026-12", cents: 14_00 },
  ];

  it("lists current partners and anyone else who earned commission that month, highest first", () => {
    const rows = buildPartnerMonth({
      accountId: "roman", month: "2026-11",
      partners: [{ accountId: "klaus", name: "Klaus H." }, { accountId: "sven", name: "Sven R." }, { accountId: "new", name: "93MK03" }],
      commissions,
      returns: [{ clientAccountId: "sven", month: "2026-12", cents: 93_33 }],
      formerNames: new Map([["gone", "Gone G."]]),
    });
    expect(rows.map((row) => [row.name, row.commissionCents, row.returnCents])).toEqual([
      ["Klaus H.", 314_70, null], ["Sven R.", 13_05, null], ["Gone G.", 5_00, null], [null, null, null],
    ]);
  });

  it("shows the booked return of the month and marks the investor's own row", () => {
    const rows = buildPartnerMonth({
      accountId: "sven", month: "2026-12", partners: [{ accountId: "sven", name: "Sven R." }],
      commissions: [{ partnerAccountId: "sven", clientAccountId: "sven", month: "2026-12", cents: 14_00 }],
      returns: [{ clientAccountId: "sven", month: "2026-12", cents: 93_33 }], formerNames: new Map(),
    });
    expect(rows).toEqual([{ clientAccountId: "sven", name: "Sven R.", isSelf: true, returnCents: 93_33, commissionCents: 14_00 }]);
  });

  it("lists months with commission newest first", () => {
    expect(commissionMonths(commissions)).toEqual(["2026-12", "2026-11"]);
  });

  it("leaves out a month whose commission was fully corrected away", () => {
    expect(commissionMonths([
      { partnerAccountId: "p", clientAccountId: "a", month: "2026-11", cents: 1494_27 },
      { partnerAccountId: "p", clientAccountId: "a", month: "2026-11", cents: -1494_27 },
    ])).toEqual([]);
  });
});
