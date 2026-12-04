import { beforeEach, expect, it, vi } from "vitest";
import { en } from "@/i18n/messages/en";
import { transferAction } from "./transfers";

const mocks = vi.hoisted(() => ({
  review: vi.fn(), confirm: vi.fn(), receipts: vi.fn(), after: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/i18n/server", () => ({ getI18n: async () => ({ locale: "en", messages: en }) }));
vi.mock("@/server/auth/guards", () => ({ requireInvestor: async () => ({ id: "signed-in-sender" }) }));
vi.mock("@/server/request", () => ({ getClientIp: async () => null }));
vi.mock("@/server/rate-limit", () => ({
  consumeRateLimit: async () => ({ allowed: true }), rateLimitRules: { moneyMovementPerUser: {} },
}));
vi.mock("@/server/services/transfers", () => ({ reviewTransfer: mocks.review, confirmTransfer: mocks.confirm }));
vi.mock("@/server/request-mail", () => ({ sendTransferReceipts: mocks.receipts }));

const reviewId = "11111111-1111-4111-8111-111111111111";
const reviewed = { reviewId, recipientCode: "INV-002", maskedName: "A••• B•••", amountCents: 12550, remainingCents: 30000, canEmailBoth: true };

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}
beforeEach(() => vi.resetAllMocks());

it("only prepares the review on the first submission", async () => {
  mocks.review.mockResolvedValue(reviewed);
  const result = await transferAction({ status: "idle" }, form({ intent: "review", recipient: "inv-002", amount: "125.50" }));
  expect(mocks.review).toHaveBeenCalledWith("signed-in-sender", "INV-002", 12550);
  expect(result).toEqual({ status: "review", review: reviewed });
  expect(mocks.confirm).not.toHaveBeenCalled();
  expect(mocks.after).not.toHaveBeenCalled();
});

it("confirms the stored review and sends only the receipts returned by the first booking", async () => {
  const receipt = { reference: "AZ-SHARED", amountCents: 12550, sender: { code: "INV-001", email: "s@example.test" },
    recipient: { code: "INV-002", email: "r@example.test" } };
  mocks.confirm.mockResolvedValueOnce({ reference: receipt.reference, receipt })
    .mockResolvedValueOnce({ reference: receipt.reference, receipt: null });
  const changedFields = form({ intent: "confirm", reviewId, sender: "other", recipient: "INV-003", amount: "900", remainingCents: "0" });
  const changedState = { status: "review" as const, review: { ...reviewed, recipientCode: "INV-003", amountCents: 90000 } };
  const first = await transferAction(changedState, changedFields);
  expect(first).toEqual({ status: "success", message: en.transfers.success(receipt.reference) });
  expect(await transferAction(changedState, changedFields)).toEqual(first);
  expect(mocks.confirm.mock.calls).toEqual(Array(2).fill(["signed-in-sender", reviewId, null]));
  expect(mocks.after).toHaveBeenCalledTimes(1);
  await mocks.after.mock.calls[0][0]();
  expect(mocks.receipts).toHaveBeenCalledExactlyOnceWith(receipt);
});

it("requires a valid review ID before a confirmation can reach the ledger", async () => {
  const result = await transferAction({ status: "idle" }, form({ intent: "confirm", amount: "100", recipient: "INV-002" }));
  expect(result.status).toBe("error");
  expect(mocks.confirm).not.toHaveBeenCalled();
  expect(mocks.after).not.toHaveBeenCalled();
});
