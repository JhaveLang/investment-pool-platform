import type { MetadataRoute } from "next";
import { PRIVATE_PATHS, SITE_ORIGIN } from "@/lib/site";

/** /robots.txt: public pages may be crawled, signed-in areas and the API not; points to the sitemap. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...PRIVATE_PATHS] },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
    host: SITE_ORIGIN,
  };
}
