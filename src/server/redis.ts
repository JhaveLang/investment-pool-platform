import { inAmplifyProduction } from "./preview";
import { valkey } from "./valkey";
import Redis from "ioredis";
import { getRedisUrl } from "@/server/env";

const globalForRedis = globalThis as typeof globalThis & { redisClient?: Redis };

/** Lazily created shared client; fails fast so a Redis outage never blocks requests for long. */
export function getRedis(): Redis {
  if (!globalForRedis.redisClient) {
    const client = new Redis(getRedisUrl(), {
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
    });
    client.on("error", (error) => console.error("[redis]", error.message));
    globalForRedis.redisClient = client;
  }
  return globalForRedis.redisClient;
}

/** Keep the existing single-node ioredis path for Docker and local development. */
export async function pingRedis() {
  return inAmplifyProduction() ? (await valkey()).ping() : getRedis().ping();
}

/** Clears a counter, e.g. an account's failed logins after it signs in successfully. */
export async function resetWindow(key: string) {
  if (inAmplifyProduction()) {
    await (await valkey()).del("production:" + key);
    return;
  }
  await getRedis().del(key);
}

export async function incrementWindow(key: string, seconds: number) {
  if (inAmplifyProduction()) {
    const cluster = await valkey();
    key = "production:" + key;
    const [count, , ttl] = await cluster.multi(key).incr(key).expire(key, seconds, "NX").ttl(key).exec();
    return { count: Number(count), ttl: Number(ttl) };
  }
  const results = await getRedis().multi().incr(key).expire(key, seconds, "NX").ttl(key).exec();
  if (!results || results.some(([error]) => error)) throw new Error("Rate limit counter failed");
  return { count: Number(results[0][1]), ttl: Number(results[2][1]) };
}
