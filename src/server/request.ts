import "server-only";
import { isIP } from "node:net";
import { headers } from "next/headers";

/**
 * The address in CloudFront's `CloudFront-Viewer-Address` ("198.51.100.10:46532", "2001:db8::1:46532"),
 * without the port; null when it is missing or not an IP address.
 */
export function viewerAddressIp(value: string | null): string | null {
  if (!value) return null;
  const portAt = value.lastIndexOf(":");
  if (portAt <= 0) return null;
  const address = value.slice(0, portAt).replace(/^\[|\]$/g, "");
  return isIP(address) ? address : null;
}

/**
 * Client IP for rate limiting and the activity log. On Amplify, CloudFront's viewer address: it comes from the
 * connection itself, while the first X-Forwarded-For entry is whatever the client sent (measured on Amplify 2026-12-09: a
 * client's own value is kept in front of the entries the platform appends, while CloudFront replaces a
 * client-sent viewer address with the real one). Elsewhere (local, Docker behind
 * Caddy) the reverse proxy's X-Forwarded-For.
 */
export async function getClientIp(): Promise<string | null> {
  const requestHeaders = await headers();
  const viewer = viewerAddressIp(requestHeaders.get("cloudfront-viewer-address"));
  if (viewer) return viewer;
  const forwardedFor = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwardedFor || requestHeaders.get("x-real-ip") || null;
}
