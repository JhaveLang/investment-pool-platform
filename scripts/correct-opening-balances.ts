/**
 * Books corrections of the carried-over 1 December balances, with the partner's commission moving by 15 % of each
 * change, the way the November recalculations of 13 and 14 December 2026 were booked:
 * - per investor, an `opening_balance` line on their opening balance and an "opening_balance.booked" log entry;
 * - per partner, one `commission_correction` line with a part per client and a "partner_commission.booked" log entry.
 *
 *   tsx --conditions=react-server scripts/correct-opening-balances.ts <corrections.json>            preview, rolled back
 *   tsx --conditions=react-server scripts/correct-opening-balances.ts <corrections.json> --apply    book it
 *
 * The file is private JSON: { recalculation, note, commissionNote, rows: [{ code, deltaCents, expectedBalanceCents,
 * detail }] }. `expectedBalanceCents` is the sum of the investor's opening-balance lines when the corrections were
 * worked out; any difference stops the whole booking, so nothing is corrected twice or on a changed figure.
 */
import { readFile } from "node:fs/promises";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { closeDb, getDb } from "@/server/db/client";
import { accounts, commissionCorrectionParts, ledgerEntries, openingBalances, referrals, users } from "@/server/db/schema";
import { recordAudit } from "@/server/services/audit";
import { postLedgerEntries } from "@/server/services/ledger";

const COMMISSION_PERCENT = 15;

const fileSchema = z.object({
  recalculation: z.string().regex(/^[a-z0-9-]{8,80}$/),
  note: z.string().min(10).max(400),
  commissionNote: z.string().min(10).max(300),
  rows: z.array(z.object({
    code: z.string().min(4).max(20),
    deltaCents: z.number().int().refine((value) => value !== 0),
    expectedBalanceCents: z.number().int(),
    detail: z.string().max(400),
  }).strict()).min(1),
}).strict();

class Preview extends Error {}

/** 15 % of a change, rounded half away from zero, as the corrections of 13 December. */
const commissionOf = (deltaCents: number) => Math.sign(deltaCents) * Math.round((Math.abs(deltaCents) * COMMISSION_PERCENT) / 100);
const euro = (cents: number) => (cents / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 });

async function main() {
  const [file, flag, ...extra] = process.argv.slice(2);
  if (!file || extra.length || (flag && flag !== "--apply")) throw new Error("Usage: correct-opening-balances.ts <corrections.json> [--apply]");
  const input = fileSchema.parse(JSON.parse(await readFile(file, "utf8")));
  const codes = input.rows.map((row) => row.code);
  if (new Set(codes).size !== codes.length) throw new Error("Duplicate investor ID.");

  const db = getDb();
  try {
    await db.transaction(async (tx) => {
      const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
      if (admins.length !== 1) throw new Error(`Expected exactly one admin, found ${admins.length}.`);
      const adminId = admins[0].id;

      const found = await tx.select({ code: users.investorCode, accountId: accounts.id, openingBalanceId: openingBalances.id, balanceDate: openingBalances.balanceDate })
        .from(users).innerJoin(accounts, eq(accounts.userId, users.id)).innerJoin(openingBalances, eq(openingBalances.accountId, accounts.id))
        .where(inArray(users.investorCode, codes));
      const byCode = new Map(found.map((row) => [row.code, row]));
      const missing = codes.filter((code) => !byCode.has(code));
      if (missing.length || found.length !== codes.length) throw new Error(`No single account with an opening balance for: ${missing.join(", ") || "duplicates"}.`);

      const accountIds = found.map((row) => row.accountId);
      const sums = await tx.select({ accountId: ledgerEntries.accountId, cents: sql<number>`sum(${ledgerEntries.amountCents})`.mapWith(Number) })
        .from(ledgerEntries).where(and(inArray(ledgerEntries.accountId, accountIds), eq(ledgerEntries.entryType, "opening_balance")))
        .groupBy(ledgerEntries.accountId);
      const sumByAccount = new Map(sums.map((row) => [row.accountId, row.cents]));
      const changed = input.rows.filter((row) => sumByAccount.get(byCode.get(row.code)!.accountId) !== row.expectedBalanceCents);
      if (changed.length) throw new Error(`The 1 December balance changed since the calculation: ${changed.map((row) => row.code).join(", ")}.`);

      const partners = await tx.select({ clientAccountId: referrals.clientAccountId, partnerAccountId: referrals.partnerAccountId, fixedCents: referrals.fixedCommissionCents, partnerCode: users.investorCode })
        .from(referrals).innerJoin(accounts, eq(accounts.id, referrals.partnerAccountId)).innerJoin(users, eq(users.id, accounts.userId))
        .where(inArray(referrals.clientAccountId, accountIds));
      const partnerByClient = new Map(partners.map((row) => [row.clientAccountId, row]));

      // The client's November commission line: the partner's commission on the client's opening balance.
      const commissionLines = await tx.select({ id: ledgerEntries.id, clientAccountId: sql<string>`reward.account_id` })
        .from(ledgerEntries)
        .innerJoin(sql`ledger_entries reward`, sql`reward.id = ${ledgerEntries.rewardEntryId}`)
        .where(and(eq(ledgerEntries.entryType, "partner_commission"), sql`reward.entry_type = 'opening_balance'`, inArray(sql`reward.account_id`, accountIds)));

      const commissionByPartner = new Map<string, { partnerCode: string; parts: { correctedEntryId: number; amountCents: number; clientCode: string }[] }>();
      const notes: string[] = [];
      for (const row of input.rows) {
        const { accountId, openingBalanceId, balanceDate } = byCode.get(row.code)!;
        const before = sumByAccount.get(accountId)!;
        await postLedgerEntries(tx, [{ accountId, entryType: "opening_balance", amountCents: row.deltaCents, createdByUserId: adminId, openingBalanceId }]);
        await recordAudit(tx, {
          actorUserId: adminId, action: "opening_balance.booked", entityType: "account", entityId: accountId,
          metadata: { note: `${input.note} ${row.detail}`.trim(), correction: true, amountCents: row.deltaCents, balanceDate,
            investorCode: row.code, recalculation: input.recalculation, balanceBeforeCents: before, balanceAfterCents: before + row.deltaCents },
        });

        const partner = partnerByClient.get(accountId);
        if (!partner) continue;
        if (partner.fixedCents) { notes.push(`${row.code}: fixed commission for ${partner.partnerCode}, unchanged`); continue; }
        // The line may sit with a former partner when the client was moved (11 December); the correction goes to the
        // current partner and points at that line, as on 13 December.
        const lines = commissionLines.filter((line) => line.clientAccountId === accountId);
        if (lines.length !== 1) { notes.push(`${row.code}: ${lines.length} November commission lines for ${partner.partnerCode}, commission unchanged`); continue; }
        const amountCents = commissionOf(row.deltaCents);
        if (amountCents === 0) continue;
        const entry = commissionByPartner.get(partner.partnerAccountId) ?? { partnerCode: partner.partnerCode!, parts: [] };
        entry.parts.push({ correctedEntryId: lines[0].id, amountCents, clientCode: row.code });
        commissionByPartner.set(partner.partnerAccountId, entry);
      }

      for (const [partnerAccountId, { partnerCode, parts }] of commissionByPartner) {
        const amountCents = parts.reduce((total, part) => total + part.amountCents, 0);
        if (amountCents === 0) continue;
        // A commission correction carries no source (the database requires none); the parts and the log say what it corrects.
        const correctionPosting = { accountId: partnerAccountId, entryType: "commission_correction", amountCents, createdByUserId: adminId };
        await postLedgerEntries(tx, [correctionPosting as unknown as Parameters<typeof postLedgerEntries>[1][number]]);
        const [correction] = await tx.select({ id: ledgerEntries.id }).from(ledgerEntries)
          .where(and(eq(ledgerEntries.accountId, partnerAccountId), eq(ledgerEntries.entryType, "commission_correction")))
          .orderBy(sql`${ledgerEntries.id} desc`).limit(1);
        await tx.insert(commissionCorrectionParts).values(parts.map((part) => ({ correctionEntryId: correction.id, correctedEntryId: part.correctedEntryId, amountCents: part.amountCents })));
        await recordAudit(tx, {
          actorUserId: adminId, action: "partner_commission.booked", entityType: "account", entityId: partnerAccountId,
          metadata: { note: `${input.commissionNote} ${parts.map((part) => part.clientCode).join(", ")}`, correction: true, amountCents,
            investorCode: partnerCode, recalculation: input.recalculation, correctsEntryIds: parts.map((part) => part.correctedEntryId) },
        });
        console.log(`commission ${partnerCode}: ${euro(amountCents)} (${parts.map((part) => `${part.clientCode} ${euro(part.amountCents)}`).join(", ")})`);
      }

      // Every touched account's running balance must still equal the sum of its ledger.
      const touched = [...accountIds, ...commissionByPartner.keys()];
      const [mismatch] = await tx.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(accounts)
        .where(and(inArray(accounts.id, touched), sql`${accounts.balanceCents} <> (select coalesce(sum(le.amount_cents), 0) from ledger_entries le where le.account_id = ${accounts.id})`));
      if (mismatch.count) throw new Error(`${mismatch.count} accounts out of balance after booking.`);

      const total = input.rows.reduce((sum, row) => sum + row.deltaCents, 0);
      const commissionTotal = [...commissionByPartner.values()].flatMap((entry) => entry.parts).reduce((sum, part) => sum + part.amountCents, 0);
      console.log(`${input.rows.length} balances corrected: ${euro(total)} €; commission of ${commissionByPartner.size} partners: ${euro(commissionTotal)} €.`);
      for (const note of notes) console.log(`note: ${note}`);
      if (flag !== "--apply") throw new Preview();
    });
    console.log("Booked.");
  } catch (error) {
    if (error instanceof Preview) console.log("Preview only: rolled back, nothing saved.");
    else throw error;
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
