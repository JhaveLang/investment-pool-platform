import { createDatabaseConnector, type DatabaseConnector } from "@aws-amplifygen3/db-js";
import type { PoolConfig } from "pg";
import { getDatabaseUrl } from "@/server/env";
import { inAmplifyProduction } from "@/server/preview";

let relay: DatabaseConnector | undefined;

/** Both Drizzle and LISTEN open connections lazily. The SDK refreshes expiring tokens and
 * coalesces concurrent requests. Never persist an IAM token in a connection string. */
export function databaseOptions(): PoolConfig {
  if (!inAmplifyProduction()) return { connectionString: getDatabaseUrl(), max: 10 };
  const connector = (relay ??= createDatabaseConnector());
  const host = process.env.AMPLIFY_DATABASE_HOST;
  const port = Number(process.env.AMPLIFY_DATABASE_PORT);
  const database = process.env.AMPLIFY_DATABASE_NAME;
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !database) {
    throw new Error("Missing Amplify PostgreSQL relay settings");
  }
  return {
    host, port, database, user: "amplify_admin",
    password: async () => (await connector.credentials()).password,
    ssl: { rejectUnauthorized: true },
    // Idle connections stay open 10 minutes: opening one through the relay (TLS plus a signed token) costs far more
    // than a query, and a page often comes minutes after the last one.
    max: 5, idleTimeoutMillis: 10 * 60_000, connectionTimeoutMillis: 10_000,
    maxLifetimeSeconds: 50 * 60,
  };
}
