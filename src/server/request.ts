import "server-only";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { inAmplifyProduction } from "@/server/preview";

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

let checksLogged = 0;

/**
 * Temporary check, Amplify only and without any address: whether the viewer address matches the entry CloudFront
 * put in X-Forwarded-For (the platform adds three more after it), also when a client sends its own values.
 * Remove once confirmed.
 */
function logViewerCheck(requestHeaders: Headers, viewer: string | null) {
  if (!inAmplifyProduction() || checksLogged >= 20) return;
  checksLogged += 1;
  const entries = (requestHeaders.get("x-forwarded-for") ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
  console.info(`[client-ip] viewer=${viewer ? "ok" : "missing"} matches-forwarded=${viewer !== null && entries.at(-4) === viewer} entries=${entries.length}`);
}

/**
 * Client IP for rate limiting and the activity log. On Amplify, CloudFront's viewer address: it comes from the
 * connection itself, while the first X-Forwarded-For entry is whatever the client sent (measured 2026-12-09: a
 * client's own value is kept in front of the entries the platform appends). Elsewhere (local, Docker behind
 * Caddy) the reverse proxy's X-Forwarded-For.
 */
export async function getClientIp(): Promise<string | null> {
  const requestHeaders = await headers();
  const viewer = viewerAddressIp(requestHeaders.get("cloudfront-viewer-address"));
  logViewerCheck(requestHeaders, viewer);
  if (viewer) return viewer;
  const forwardedFor = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwardedFor || requestHeaders.get("x-real-ip") || null;
}
