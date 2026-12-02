/** Import private JSON rows { investorCode, fullName, referredBy: string | null }. */
import { readFile } from "node:fs/promises";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { INVESTOR_CODE_PATTERN } from "@/lib/investor-code";
import { closeDb, getDb } from "@/server/db/client";
import { accounts, referrals, users } from "@/server/db/schema";
import { recordAudit } from "@/server/services/audit";

const code = z.string().regex(INVESTOR_CODE_PATTERN);
const rosterSchema = z.array(z.object({
  investorCode: code,
  fullName: z.string().trim().min(2).max(120),
  referredBy: code.nullable(),
}).strict()).min(1);

async function main() {
  const [file, adminEmail, flag, ...extra] = process.argv.slice(2);
  if (!file || !adminEmail || extra.length || (flag && flag !== "--apply")) {
    throw new Error("Usage: tsx --conditions=react-server scripts/import-referral-roster.ts <private.json> <admin-email> [--apply]");
  }
  if (!process.env.DATABASE_URL) process.loadEnvFile();
  const rows = rosterSchema.parse(JSON.parse(await readFile(file, "utf8")));
  const roster = new Map(rows.map(row => [row.investorCode, row]));
  if (roster.size !== rows.length) throw new Error("Duplicate investor ID in the roster.");
  for (const row of rows) {
    const seen = new Set([row.investorCode]);
    let parent = row.referredBy;
    while (parent) {
      if (seen.has(parent) || !roster.has(parent)) throw new Error(`Invalid referral chain for ${row.investorCode}.`);
      seen.add(parent);
      parent = roster.get(parent)!.referredBy;
    }
  }

  const result = await getDb().transaction(async tx => {
    const [admin] = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.role, "admin"), eq(users.email, adminEmail.trim().toLowerCase())));
    if (!admin) throw new Error("The supplied admin is missing from the target database.");
    const existing = await tx.select({ code: users.investorCode, name: users.fullName, role: users.role, account: accounts.id })
      .from(users).leftJoin(accounts, eq(accounts.userId, users.id)).where(inArray(users.investorCode, [...roster.keys()]));
    const accountIds = new Map<string, string>();
    for (const user of existing) {
      if (!user.code || !user.account || user.role !== "investor" || user.name !== roster.get(user.code)?.fullName) {
        throw new Error(`Existing identity conflicts with roster ID ${user.code}.`);
      }
      accountIds.set(user.code, user.account);
    }
    const previous = accountIds.size ? await tx.select().from(referrals)
      .where(inArray(referrals.clientAccountId, [...accountIds.values()])) : [];
    const parents = new Map(previous.map(link => [link.clientAccountId, link.partnerAccountId]));
    const missing = rows.filter(row => !accountIds.has(row.investorCode));
    const newLinks = rows.filter(row => {
      const child = accountIds.get(row.investorCode);
      const prior = child && parents.get(child);
      if (prior && (!row.referredBy || prior !== accountIds.get(row.referredBy))) {
        throw new Error(`Existing referral conflicts with roster ID ${row.investorCode}.`);
      }
      return row.referredBy !== null && !prior;
    });
    if (flag === "--apply") {
      for (const row of missing) {
        const [user] = await tx.insert(users).values({ fullName: row.fullName, investorCode: row.investorCode, role: "investor" }).returning({ id: users.id });
        const [account] = await tx.insert(accounts).values({ userId: user.id }).returning({ id: accounts.id });
        accountIds.set(row.investorCode, account.id);
        await recordAudit(tx, { actorUserId: admin.id, action: "user.created", entityType: "user", entityId: user.id,
          metadata: { investorName: row.fullName, investorCode: row.investorCode, source: "referral-roster" } });
      }
      for (const row of newLinks) {
        const clientAccountId = accountIds.get(row.investorCode)!;
        await tx.insert(referrals).values({ clientAccountId, partnerAccountId: accountIds.get(row.referredBy!)! });
        await recordAudit(tx, { actorUserId: admin.id, action: "partner.assigned", entityType: "account", entityId: clientAccountId,
          metadata: { code: row.referredBy, source: "referral-roster" } });
      }
    }
    return { accounts: missing.length, referrals: newLinks.length };
  }, { isolationLevel: "serializable", accessMode: flag === "--apply" ? "read write" : "read only" });
  console.log(flag === "--apply" ? "Imported" : "Preview", result);
}

main().catch(error => { console.error(error instanceof Error ? error.message : "Import failed"); process.exitCode = 1; }).finally(closeDb);
