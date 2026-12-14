import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // No plugins, no <base> hijacking, forms post only to this site, and no framing. Script, style and image sources
  // stay open: limiting them needs per-request nonces for Next.js's inline scripts.
  { key: "Content-Security-Policy", value: "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" },
];

// Cache Components is intentionally disabled: every page renders per-investor
// financial data that must be read fresh from PostgreSQL on each request.
const nextConfig: NextConfig = {
  // The Docker build sets NEXT_OUTPUT=standalone to get a self-contained server bundle.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  poweredByHeader: false,
  images: { qualities: [75, 90] },
  // With the saved dev cache, pages reloaded in an endless loop after the dev server was stopped, code changed and
  // the server started again (Next.js 16.4.6). Only affects `next dev`; try without this after a Next.js update.
  experimental: { turbopackFileSystemCacheForDev: false },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Signed-in areas and the API stay out of search results; the public pages may be indexed (src/lib/site.ts).
      {
        source: "/:section(dashboard|transactions|partners|savings-plan|deposit|withdraw|transfer|promos|profile|admin|api)/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      // Let Next cache immutable chunks and optimized images. Page data stays private.
      {
        source: "/((?!_next/static/|_next/image$).*)",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
