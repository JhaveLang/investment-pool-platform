/** The tabs of the investor window on the investor list, in order; the window opens on the first. */
export const INVESTOR_WINDOW_TABS = ["zugang", "sonstiges", "partner", "konto", "profil"] as const;
export type InvestorWindowTab = (typeof INVESTOR_WINDOW_TABS)[number];

/** Query parameters of the window: the investor's user id and the tab, and the ledger and activity pagers inside it. */
export const INVESTOR_WINDOW_PARAMS = { investor: "investor", tab: "tab", ledger: "ledger", activity: "activity" } as const;

/** The investor list's address with its filters, optionally with an investor's window open on a tab. */
export function investorListHref(listQuery: Record<string, string | undefined>, open?: { investorId: string; tab: InvestorWindowTab }): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(listQuery)) if (value) params.set(key, value);
  if (open) {
    params.set(INVESTOR_WINDOW_PARAMS.investor, open.investorId);
    params.set(INVESTOR_WINDOW_PARAMS.tab, open.tab);
  }
  const query = params.toString();
  return query ? `/admin/investors?${query}` : "/admin/investors";
}
