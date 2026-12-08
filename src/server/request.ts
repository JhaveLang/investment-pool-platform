import "server-only";
import { headers } from "next/headers";
import { inAmplifyProduction } from "@/server/preview";

const PRIVATE_ADDRESS = /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:)/i;
let forwardingShapesLogged = 0;

/**
 * Temporary: records how many proxies add themselves to X-Forwarded-For on Amplify, without any address, so
 * getClientIp can take the entry the platform itself appended instead of the first one, which a client can set.
 * Remove once that is settled.
 */
function logForwardingShape(requestHeaders: Headers) {
  if (!inAmplifyProduction() || forwardingShapesLogged >= 20) return;
  forwardingShapesLogged += 1;
  const entries = (requestHeaders.get("x-forwarded-for") ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
  const kinds = entries.map((entry) => (PRIVATE_ADDRESS.test(entry) ? "private" : "public")).join(",") || "none";
  console.info(`[client-ip] x-forwarded-for entries=${entries.length} kinds=${kinds} cloudfront-viewer-address=${requestHeaders.has("cloudfront-viewer-address")} x-real-ip=${requestHeaders.has("x-real-ip")}`);
}

/**
 * Best-effort client IP for rate limiting and the activity log. Relies on the reverse
 * proxy (nginx, Caddy, load balancer) setting X-Forwarded-For in production.
 */
export async function getClientIp(): Promise<string | null> {
  const requestHeaders = await headers();
  logForwardingShape(requestHeaders);
  const forwardedFor = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwardedFor || requestHeaders.get("x-real-ip") || null;
}
