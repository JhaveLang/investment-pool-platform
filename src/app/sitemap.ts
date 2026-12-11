import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, SITE_ORIGIN } from "@/lib/site";

/** /sitemap.xml: the public pages for Google and Bing (signed-in areas are not listed). */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map(({ path, changeFrequency, priority }) => ({
    url: `${SITE_ORIGIN}${path === "/" ? "" : path}`,
    changeFrequency,
    priority,
  }));
}
