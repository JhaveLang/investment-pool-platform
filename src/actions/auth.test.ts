import { beforeEach, expect, it, vi } from "vitest";
import { en } from "@/i18n/messages/en";
import { loginAction } from "./auth";

const mocks = vi.hoisted(() => ({
  limits: vi.fn(), reset: vi.fn(), accountKey: vi.fn(), authenticate: vi.fn(), createSession: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/i18n/server", () => ({ getI18n: async () => ({ locale: "en", messages: en }) }));
vi.mock("@/server/request", () => ({ getClientIp: async () => "198.51.100.7" }));
vi.mock("@/server/rate-limit", () => ({
  consumeRateLimits: mocks.limits, resetRateLimit: mocks.reset,
  rateLimitRules: { loginPerIp: { limit: 20, windowSeconds: 900 }, loginPerAccount: { limit: 5, windowSeconds: 900 } },
}));
vi.mock("@/server/services/auth", () => ({ authenticate: mocks.authenticate, createInvestor: vi.fn(), loginAccountKey: mocks.accountKey }));
vi.mock("@/server/auth/session", () => ({ createSession: mocks.createSession, deleteCurrentSession: vi.fn(), getCurrentUser: vi.fn() }));
vi.mock("@/server/auth/guards", () => ({ homePathForRole: (role: string) => (role === "admin" ? "/admin" : "/dashboard") }));
vi.mock("@/server/queries/investor", () => ({ hasDeposit: async () => true }));
vi.mock("@/server/request-mail", () => ({ sendRegistrationMail: vi.fn() }));
vi.mock("@/server/services/audit", () => ({ recordAudit: vi.fn() }));
vi.mock("@/server/db/client", () => ({ getDb: vi.fn() }));

function form(login: string, password = "a-long-password") {
  const data = new FormData();
  data.set("login", login);
  data.set("password", password);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.limits.mockResolvedValue({ allowed: true });
  mocks.accountKey.mockResolvedValue("user:u-1");
});

it("counts sign-ins per account, whether by email or investor ID, and clears the count after a success", async () => {
  mocks.authenticate.mockResolvedValue({ id: "u-1", role: "admin" });
  await expect(loginAction({ status: "idle" }, form("Admin@Example.test"))).rejects.toThrow("redirect:/admin");
  expect(mocks.accountKey).toHaveBeenCalledWith({ email: "admin@example.test" });
  expect(mocks.limits).toHaveBeenCalledWith([
    { key: "login:ip:198.51.100.7", rule: { limit: 20, windowSeconds: 900 } },
    { key: "login:account:user:u-1", rule: { limit: 5, windowSeconds: 900 } },
  ]);
  expect(mocks.createSession).toHaveBeenCalledWith("u-1");
  expect(mocks.reset).toHaveBeenCalledWith("login:account:user:u-1");

  mocks.authenticate.mockResolvedValue({ id: "u-1", role: "investor" });
  await expect(loginAction({ status: "idle" }, form("01sk04"))).rejects.toThrow("redirect:/dashboard");
  expect(mocks.accountKey).toHaveBeenLastCalledWith({ investorCode: "01SK04" });
  expect(mocks.limits.mock.calls[1][0][1].key).toBe("login:account:user:u-1");
});

it("keeps the count after a wrong password", async () => {
  mocks.authenticate.mockResolvedValue(null);
  const result = await loginAction({ status: "idle" }, form("01SK04", "wrong-password"));
  expect(result).toMatchObject({ status: "error", message: en.auth.invalidCredentials });
  expect(mocks.createSession).not.toHaveBeenCalled();
  expect(mocks.reset).not.toHaveBeenCalled();
});

it("stops before checking the password once the limit is reached", async () => {
  mocks.limits.mockResolvedValue({ allowed: false, retryAfterSeconds: 600 });
  const result = await loginAction({ status: "idle" }, form("01SK04"));
  expect(result.status).not.toBe("success");
  expect(mocks.authenticate).not.toHaveBeenCalled();
  expect(mocks.reset).not.toHaveBeenCalled();
});
