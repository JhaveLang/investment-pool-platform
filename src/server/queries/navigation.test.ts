import { beforeEach, expect, it, vi } from "vitest";
import { getAccountBalance, getAvailableBalance } from "./investor";

const mocks = vi.hoisted(() => ({
  read: vi.fn(), payout: vi.fn(), locked: vi.fn(), promo: vi.fn(), reserve: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({ select: () => ({ from: () => ({ where: () => ({ limit: mocks.read }) }) }) }),
}));
vi.mock("./accrual", () => ({
  loadReservedPayoutCents: mocks.payout, loadLockedCapital: mocks.locked,
  loadReservedPromoBookingCents: mocks.promo, loadActivePromoStandardReserveCents: mocks.reserve,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.read.mockResolvedValue([{ id: "account", balanceCents: 10000 }]);
  mocks.payout.mockResolvedValue(400);
  mocks.locked.mockResolvedValue({ lockedCents: 2000, nextUnlockOn: "2027-01-01" });
  mocks.promo.mockResolvedValue(500);
  mocks.reserve.mockResolvedValue(1000);
});

it("reads the current transaction balance once, without dashboard aggregates", async () => {
  expect(await getAccountBalance("user")).toEqual({ accountId: "account", balanceCents: 10000 });
  expect(mocks.read).toHaveBeenCalledTimes(1);
  expect(mocks.locked).not.toHaveBeenCalled();
  mocks.read.mockResolvedValueOnce([]);
  await expect(getAccountBalance("user")).rejects.toMatchObject({ code: "ACCOUNT_MISSING" });
});

it("keeps all holds in the available balance and reads changes on the next request", async () => {
  expect(await getAvailableBalance("user")).toMatchObject({
    accountId: "account", availableCents: 6100, nextUnlockOn: "2027-01-01", lockedCents: 2000,
  });
  mocks.read.mockResolvedValueOnce([{ id: "account", balanceCents: 3000 }]);
  expect((await getAvailableBalance("user")).availableCents).toBe(0);
  expect(mocks.read).toHaveBeenCalledTimes(2);
});
