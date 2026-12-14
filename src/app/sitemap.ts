import type { MetadataRoute } from "next";
import { LEGAL_PAGE_KEYS } from "@/lib/legal-pages";
import { PUBLIC_PAGES, SITE_ORIGIN } from "@/lib/site";
import { listPublishedLegalPages } from "@/server/queries/legal-pages";

// Read on every request: Impressum and Datenschutz are listed only while they are published (Admin → Website-
// Einstellungen). A hidden one shows "not found" with noindex, which Google reports as an error when the sitemap
// names it.
export const dynamic = "force-dynamic";

const LEGAL_PATHS = new Set<string>(LEGAL_PAGE_KEYS.map((page) => `/${page}`));

/** /sitemap.xml: the public pages for Google and Bing (signed-in areas and unpublished legal pages are not listed). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const published = new Set((await listPublishedLegalPages()).map(({ page }) => `/${page}`));
  return PUBLIC_PAGES.filter(({ path }) => !LEGAL_PATHS.has(path) || published.has(path)).map(({ path, changeFrequency, priority }) => ({
    url: `${SITE_ORIGIN}${path === "/" ? "" : path}`,
    changeFrequency,
    priority,
  }));
}
