import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { pingRedis } from "@/server/redis";

async function probe(check: () => Promise<unknown>) {
  try {
    await check();
    return "up";
  } catch {
    return "down";
  }
}

/** Production readiness includes the migrated schema and Valkey. Local Redis remains optional. */
export async function GET() {
  const production = Boolean(process.env.AMPLIFY_BACKEND_BRANCH_ARN);
  const [database, redis] = await Promise.all([
    probe(async () => getDb().execute(production
      ? sql`select 1 from public.users, public.ledger_entries, public.transfer_reviews limit 0`
      : sql`select 1`)),
    probe(async () => {
      if (await pingRedis() !== "PONG") throw new Error("Unexpected cache reply");
    }),
  ]);
  const status = database === "up" && (!production || redis === "up") ? "ok" : "error";
  return Response.json({ status, database, redis }, {
    status: status === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" },
  });
}
