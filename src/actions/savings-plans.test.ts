import { beforeEach, expect, it, vi } from "vitest";
import { en } from "@/i18n/messages/en";
import { DomainError } from "@/lib/errors";
import { bookSavingsPaymentAction, confirmSavingsOrderAction, createSavingsPlanAction, deleteSavingsPlanAction } from "./savings-plans";

const mocks = vi.hoisted(() => ({ create: vi.fn(), remove: vi.fn(), book: vi.fn(), confirm: vi.fn(), after: vi.fn(), limit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/i18n/server", () => ({ getI18n: async () => ({ locale: "en", messages: en }) }));
vi.mock("@/server/auth/guards", () => ({
  requireInvestor: async () => ({ id: "investor-1", fullName: "Sven K.", investorCode: "01SK04" }),
  requireAdmin: async () => ({ id: "admin-1" }),
}));
vi.mock("@/server/request", () => ({ getClientIp: async () => null }));
vi.mock("@/server/rate-limit", () => ({ consumeRateLimit: mocks.limit, rateLimitRules: { moneyMovementPerUser: {} } }));
vi.mock("@/server/request-mail", () => ({ sendSavingsPlanMail: vi.fn(), sendInvestorUpdateMail: vi.fn() }));
vi.mock("@/server/services/savings-plans", () => ({ createSavingsPlan: mocks.create, deleteSavingsPlan: mocks.remove, bookSavingsPayment: mocks.book, confirmSavingsOrder: mocks.confirm }));

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.limit.mockResolvedValue({ allowed: true });
});

it("sets up a plan with the amount in cents and the chosen day, and tells the team", async () => {
  mocks.create.mockResolvedValue({ id: "plan-1", code: "SP-AB12CD34" });
  const result = await createSavingsPlanAction({ status: "idle" }, form({ amount: "500.00", dayOfMonth: "15" }));
  expect(result).toEqual({ status: "success", message: en.savings.created });
  expect(mocks.create).toHaveBeenCalledWith({ userId: "investor-1", amountCents: 50_000, dayOfMonth: 15, ipAddress: null });
  expect(mocks.after).toHaveBeenCalledTimes(1);
});

it("refuses an unreadable amount or a day outside 1–28 before saving anything", async () => {
  expect((await createSavingsPlanAction({ status: "idle" }, form({ amount: "abc", dayOfMonth: "15" }))).status).toBe("error");
  expect((await createSavingsPlanAction({ status: "idle" }, form({ amount: "500", dayOfMonth: "31" }))).status).toBe("error");
  expect(mocks.create).not.toHaveBeenCalled();
});

it("shows the plan rules' message, e.g. an amount outside the bank-transfer range", async () => {
  mocks.create.mockRejectedValue(new DomainError("SEPA_RANGE"));
  const result = await createSavingsPlanAction({ status: "idle" }, form({ amount: "50", dayOfMonth: "1" }));
  expect(result).toMatchObject({ status: "error", message: en.domainErrors.SEPA_RANGE });
});

it("deletes only the investor's own plan", async () => {
  mocks.remove.mockResolvedValue({ id: "plan-1", code: "SP-AB12CD34" });
  expect(await deleteSavingsPlanAction("plan-1")).toEqual({ status: "success", message: en.savings.deleted });
  expect(mocks.remove).toHaveBeenCalledWith({ userId: "investor-1", planId: "plan-1", ipAddress: null });
});

it("books a received payment with its date and notifies the investor; refuses a missing date", async () => {
  mocks.book.mockResolvedValue({ auditId: 7, reference: "EZ-AAAA2222", amountCents: 50_000 });
  const ok = await bookSavingsPaymentAction("plan-1", { status: "idle" }, form({ receivedOn: "2026-12-09" }));
  expect(ok).toEqual({ status: "success", message: en.adminSavings.booked("EZ-AAAA2222") });
  expect(mocks.book).toHaveBeenCalledWith({ adminId: "admin-1", planId: "plan-1", receivedOn: "2026-12-09", ipAddress: null });
  expect((await bookSavingsPaymentAction("plan-1", { status: "idle" }, form({ receivedOn: "" }))).status).toBe("error");
  expect(mocks.book).toHaveBeenCalledTimes(1);
});

it("confirms the investor's own standing order; someone else's plan is refused", async () => {
  mocks.confirm.mockResolvedValueOnce({ plan: { id: "plan-1" }, newlyConfirmed: true }).mockRejectedValueOnce(new DomainError("NOT_FOUND"));
  expect(await confirmSavingsOrderAction("plan-1")).toEqual({ status: "success", message: en.savings.orderConfirmed });
  expect(mocks.confirm).toHaveBeenCalledWith({ userId: "investor-1", planId: "plan-1", ipAddress: null });
  expect((await confirmSavingsOrderAction("plan-2")).status).toBe("error");
});
