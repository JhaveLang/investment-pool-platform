import { NextResponse, type NextRequest } from "next/server";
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

export const config = { matcher: ["/:path*"] };
