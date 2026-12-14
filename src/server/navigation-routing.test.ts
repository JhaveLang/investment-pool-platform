import { AsyncLocalStorage } from "node:async_hooks";
import { expect, it, vi } from "vitest";
import { config } from "@/proxy";
import { SESSION_COOKIE_NAME } from "./auth/constants";

it("runs the login redirect only on private paths without the session cookie", async () => {
  vi.stubGlobal("AsyncLocalStorage", AsyncLocalStorage);
  try {
    const { unstable_doesMiddlewareMatch: matches } = await import("next/experimental/testing/server");
    for (const url of ["/", "/news", "/login", "/api/admin/notifications", "/_next/static/chunks/app.js", "/_next/image"]) {
      expect(matches({ config, url }), url).toBe(false);
    }
    for (const url of ["/admin", "/admin/investors/42/edit", "/dashboard", "/deposit", "/transactions", "/partners", "/savings-plan", "/withdraw", "/transfer", "/promos", "/profile"]) {
      expect(matches({ config, url }), url).toBe(true);
      expect(matches({ config, url, cookies: { [SESSION_COOKIE_NAME]: "check-at-server" } }), url).toBe(false);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
