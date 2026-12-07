import { afterEach, expect, it, vi } from "vitest";
import { consumeRateLimit } from "./rate-limit";
import { GET } from "@/app/api/health/route";

const mocks = vi.hoisted(() => ({
  multi: vi.fn(), exec: vi.fn(), ping: vi.fn(), local: vi.fn(), execute: vi.fn()
}));
vi.mock("server-only", () => ({}));
vi.mock("./valkey", () => ({ valkey: async () => mocks }));
vi.mock("./db/client", () => ({ getDb: () => mocks }));
vi.mock("ioredis", () => ({default: class { ping = mocks.local; on() {} }}));
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
const production = () => vi.stubEnv("AMPLIFY_BACKEND_BRANCH_ARN", "arn:aws:amplifygen3:eu-west-1:240782756416:app/investment-pool-platform/environment/production/branch/production");

it("routes all window operations to the same cluster key, preserving the original window", async () => {
  production();
  const tx = {incr: vi.fn().mockReturnThis(), expire: vi.fn().mockReturnThis(), ttl: vi.fn().mockReturnThis(), exec: mocks.exec};
  mocks.multi.mockReturnValue(tx);
  mocks.exec.mockResolvedValueOnce([1, 1, 60]).mockResolvedValueOnce([2, 0, 58]);
  const check = () => consumeRateLimit("example", {limit:1,windowSeconds:60});
  expect(await check()).toEqual({allowed:true});
  expect(await check()).toEqual({allowed:false,retryAfterSeconds:58});
  expect(mocks.multi).toHaveBeenCalledWith("production:rate-limit:example");
  expect(tx.expire).toHaveBeenCalledWith("production:rate-limit:example",60,"NX");
  expect(mocks.local).not.toHaveBeenCalled();
});

it("checks both AWS services and reports a degraded production deployment when Valkey is unavailable", async () => {
  production();
  mocks.execute.mockResolvedValue([]);
  mocks.ping.mockResolvedValueOnce("PONG").mockRejectedValueOnce(new Error("denied"));
  expect(await (await GET()).json()).toEqual({status:"ok",database:"up",redis:"up"});
  const response = await GET();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({status:"error",database:"up",redis:"down"});
});

it("keeps a local cache outage optional", async () => {
  vi.stubEnv("REDIS_URL","redis://localhost");
  mocks.execute.mockResolvedValue([]);
  mocks.local.mockRejectedValueOnce(new Error("unavailable"));
  expect(await (await GET()).json()).toEqual({status:"ok",database:"up",redis:"down"});
});

it("does not report a healthy production deployment if the schema check fails", async () => {
  production();
  mocks.execute.mockRejectedValue(new Error("missing table"));
  mocks.ping.mockResolvedValue("PONG");
  expect((await GET()).status).toBe(503);
});
