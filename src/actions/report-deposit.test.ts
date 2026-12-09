import { beforeEach, expect, it, vi } from "vitest";
import { en } from "@/i18n/messages/en";
import { DomainError } from "@/lib/errors";
import { reportDepositSentAction } from "./transactions";

const mocks = vi.hoisted(() => ({ report: vi.fn(), after: vi.fn(), mail: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/i18n/server", () => ({ getI18n: async () => ({ locale: "en", messages: en }) }));
vi.mock("@/server/auth/guards", () => ({ requireInvestor: async () => ({ id: "investor-1", fullName: "Sven K.", email: null, investorCode: "01SK04" }) }));
vi.mock("@/server/request", () => ({ getClientIp: async () => null }));
vi.mock("@/server/services/deposits", () => ({ reportDepositPayment: mocks.report, createDeposit: vi.fn() }));
vi.mock("@/server/request-mail", () => ({ sendPaymentReportedMail: mocks.mail, sendRequestMail: vi.fn() }));

const depositId = "11111111-1111-4111-8111-111111111111";
const deposit = { id: depositId, reference: "EZ-AB12CD34", amountCents: 50_000, feeCents: 0, method: "bank_transfer", asset: null, createdAt: new Date(), depositAccountId: null };

beforeEach(() => vi.clearAllMocks());

it("reports the investor's own deposit and tells the team once", async () => {
  mocks.report.mockResolvedValueOnce({ ...deposit, newlyReported: true }).mockResolvedValueOnce({ ...deposit, newlyReported: false });
  const first = await reportDepositSentAction(depositId);
  expect(first).toEqual({ status: "success", message: en.deposits.paymentReported("EZ-AB12CD34") });
  expect(mocks.report).toHaveBeenCalledWith({ userId: "investor-1", depositId, ipAddress: null });
  expect(mocks.after).toHaveBeenCalledTimes(1);
  // Clicking again changes nothing and sends no second email.
  expect(await reportDepositSentAction(depositId)).toEqual(first);
  expect(mocks.after).toHaveBeenCalledTimes(1);
});

it("refuses someone else's or an already processed deposit", async () => {
  mocks.report.mockRejectedValueOnce(new DomainError("NOT_FOUND")).mockRejectedValueOnce(new DomainError("ALREADY_PROCESSED"));
  expect((await reportDepositSentAction(depositId)).status).toBe("error");
  expect((await reportDepositSentAction(depositId)).status).toBe("error");
  expect(mocks.after).not.toHaveBeenCalled();
});

it("ignores an id that isn't one", async () => {
  expect((await reportDepositSentAction("not-a-deposit")).status).toBe("error");
  expect(mocks.report).not.toHaveBeenCalled();
});
