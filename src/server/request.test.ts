import { beforeEach, expect, it, vi } from "vitest";

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => requestHeaders.current }));
vi.mock("@/server/preview", () => ({ inAmplifyProduction: () => false }));

const { getClientIp, viewerAddressIp } = await import("./request");

beforeEach(() => {
  requestHeaders.current = new Headers();
});

it("reads the address from CloudFront's viewer address, without the port", () => {
  expect(viewerAddressIp("198.51.100.10:46532")).toBe("198.51.100.10");
  expect(viewerAddressIp("2001:db8::1:46532")).toBe("2001:db8::1");
  expect(viewerAddressIp("[2001:db8::1]:46532")).toBe("2001:db8::1");
  expect(viewerAddressIp("not-an-ip:443")).toBeNull();
  expect(viewerAddressIp("198.51.100.10")).toBeNull();
  expect(viewerAddressIp(null)).toBeNull();
});

it("prefers the viewer address over X-Forwarded-For, whose first entry a client can set", async () => {
  requestHeaders.current = new Headers({
    "cloudfront-viewer-address": "198.51.100.10:46532",
    "x-forwarded-for": "203.0.113.9, 198.51.100.10, 64.252.1.1, 10.0.0.5, 3.250.1.1",
  });
  expect(await getClientIp()).toBe("198.51.100.10");
});

it("falls back to the reverse proxy's X-Forwarded-For outside CloudFront", async () => {
  requestHeaders.current = new Headers({ "x-forwarded-for": "198.51.100.7, 10.0.0.2" });
  expect(await getClientIp()).toBe("198.51.100.7");
  requestHeaders.current = new Headers({ "x-real-ip": "198.51.100.8" });
  expect(await getClientIp()).toBe("198.51.100.8");
  requestHeaders.current = new Headers();
  expect(await getClientIp()).toBeNull();
});
