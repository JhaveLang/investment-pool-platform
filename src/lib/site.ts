/** The public address of the platform, for absolute links that search engines need (sitemap, robots.txt). */
export const SITE_ORIGIN = "https://poolkonto.com";

/** Public pages listed in the sitemap (Impressum and Datenschutz only while published). Language is chosen by cookie, so each page has a single address. */
export const PUBLIC_PAGES = [
  { path: "/", changeFrequency: "weekly", priority: 1 },
  { path: "/services", changeFrequency: "monthly", priority: 0.8 },
  { path: "/investor-guide", changeFrequency: "monthly", priority: 0.8 },
  { path: "/faq", changeFrequency: "monthly", priority: 0.7 },
  { path: "/news", changeFrequency: "weekly", priority: 0.7 },
  { path: "/register", changeFrequency: "monthly", priority: 0.6 },
  { path: "/contact", changeFrequency: "yearly", priority: 0.5 },
  { path: "/imprint", changeFrequency: "yearly", priority: 0.3 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.3 },
] as const;

/** Signed-in areas and the API: never crawled. */
export const PRIVATE_PATHS = [
  "/dashboard", "/transactions", "/partners", "/savings-plan", "/deposit", "/withdraw", "/transfer", "/promos", "/profile", "/admin", "/api/", "/reset-password/",
] as const;

/** The link an investor shares to bring in partners: registration with their ID filled in as the referral code. */
export function referralLink(investorCode: string): string {
  return `${SITE_ORIGIN}/register?ref=${encodeURIComponent(investorCode)}`;
}
