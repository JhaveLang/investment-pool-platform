"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/guards";
import { readStarter, starterKeys } from "@/server/auth/password-handoff";
import { getDb } from "@/server/db/client";
import { investorStarters, users } from "@/server/db/schema";
import { consumeRateLimit } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { recordAudit } from "@/server/services/audit";

function activeRow(id: string, code: string) {
  return and(eq(users.id, id), eq(users.investorCode, code), eq(users.role, "investor"), isNull(users.deactivatedAt));
}

/** The row popup gets a boolean. Only the eye and clipboard buttons request a password. */
export async function hasInvestorStarter(id: string, code: string) {
  await requireAdmin();
  const keys = starterKeys();
  if ((!keys.original && !keys.current) || !z.uuid().safeParse(id).success || typeof code !== "string") return false;
  const [row] = await getDb().select({ found: sql<boolean>`case when ${investorStarters.ciphertext} like 'v2.%' then ${!!keys.current}::boolean else ${!!keys.original}::boolean end` }).from(users)
    .innerJoin(investorStarters, eq(investorStarters.userId, users.id)).where(activeRow(id, code));
  return !!row?.found;
}

export async function readInvestorStarter(id: string, code: string, purpose: "show" | "copy") {
  const admin = await requireAdmin();
  if (!z.uuid().safeParse(id).success || typeof code !== "string" || !["show", "copy"].includes(purpose)) return null;
  const limit = await consumeRateLimit(`starter-read:${admin.id}`, { limit: 30, windowSeconds: 60 });
  if (!limit.allowed) throw new Error("Too many credential requests");
  const ipAddress = await getClientIp();
  return getDb().transaction(async tx => {
    const [row] = await tx.select({ passwordHash: users.passwordHash, ciphertext: investorStarters.ciphertext })
      .from(users).innerJoin(investorStarters, eq(investorStarters.userId, users.id))
      .where(activeRow(id, code)).for("share");
    if (!row?.passwordHash) return null;
    const password = readStarter({ userId: id, passwordHash: row.passwordHash }, row.ciphertext);
    if (!password) return null;
    await recordAudit(tx, { actorUserId: admin.id, action: "user.starter_accessed", entityType: "user",
      entityId: id, metadata: { investorCode: code, purpose }, ipAddress });
    return password;
  });
}
