import { NextResponse, type NextRequest, type ProxyConfig } from "next/server";
import { SESSION_COOKIE_NAME } from "@/server/auth/constants";

const privateRoutes = /^\/(dashboard|transactions|deposit|withdraw|transfer|promos|profile|admin)(\/|$)/;

export function proxy(request: NextRequest) {
  // Pages and actions verify the session and role against PostgreSQL.
  const response = privateRoutes.test(request.nextUrl.pathname) && !request.cookies.has(SESSION_COOKIE_NAME)
    ? NextResponse.redirect(new URL("/login", request.url))
    : NextResponse.next();

  // Keep this deployment out of search results until the custom domain launches.
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

// Only missing-cookie redirects need a proxy invocation. The server always validates
// the session and role. Next requires literal matcher values at build time.
export const config: ProxyConfig = {
  matcher: [{
    source: "/:section(dashboard|transactions|deposit|withdraw|transfer|promos|profile|admin)/:path*",
    missing: [{ type: "cookie", key: "pool_session" }],
  }],
};
