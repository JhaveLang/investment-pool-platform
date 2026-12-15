import "server-only";
import { and, eq } from "drizzle-orm";
import { todayIsoDate, type IsoDate } from "@/lib/calendar";
import { DomainError } from "@/lib/errors";
import { getDb } from "@/server/db/client";
import { fixPoolMaturities, openingBalances, users } from "@/server/db/schema";
import { recordAudit } from "./audit";
import { lockAccountForUser, postLedgerEntries } from "./ledger";

/**
 * Books an "Ablauf Fix-Pool": the payout of a Fix-Pool the owner ran outside the platform, credited on its maturity
 * day without a fee. It earns from that day (`accrualStart`), as on the owner's Konten page. Nothing is sent to the
 * investor. The day lies between the account's carried-over balance (which already holds earlier maturities) and today.
 */
export async function bookFixPoolMaturity(input: {
  userId: string;
  amountCents: number;
  maturedOn: IsoDate;
  note: string | null;
  adminId: string;
  ipAddress: string | null;
}): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [investor] = await tx.select({ code: users.investorCode, name: users.fullName }).from(users)
      .where(and(eq(users.id, input.userId), eq(users.role, "investor")));
    if (!investor) throw new DomainError("NOT_FOUND");
    const account = await lockAccountForUser(tx, input.userId);
    const [carried] = await tx.select({ balanceDate: openingBalances.balanceDate }).from(openingBalances)
      .where(eq(openingBalances.accountId, account.id));
    if (input.maturedOn > todayIsoDate() || (carried && input.maturedOn < carried.balanceDate)) {
      throw new DomainError("INVALID_MATURITY_DATE");
    }
    // A retried or doubled submit must not credit the payout twice: the account is locked, so this sees every booking.
    // The table is append-only, so a double booking could not be undone.
    const [booked] = await tx.select({ id: fixPoolMaturities.id }).from(fixPoolMaturities).where(and(
      eq(fixPoolMaturities.accountId, account.id), eq(fixPoolMaturities.maturedOn, input.maturedOn),
      eq(fixPoolMaturities.amountCents, input.amountCents),
    )).limit(1);
    if (booked) throw new DomainError("MATURITY_ALREADY_BOOKED");
    const [maturity] = await tx.insert(fixPoolMaturities).values({
      accountId: account.id, amountCents: input.amountCents, maturedOn: input.maturedOn, note: input.note,
      createdByUserId: input.adminId,
    }).returning({ id: fixPoolMaturities.id });
    await postLedgerEntries(tx, [{
      accountId: account.id, entryType: "fix_pool_maturity", amountCents: input.amountCents,
      createdByUserId: input.adminId, fixPoolMaturityId: maturity.id,
    }]);
    await recordAudit(tx, {
      actorUserId: input.adminId, action: "fix_pool_maturity.booked", entityType: "account", entityId: account.id,
      metadata: { investorCode: investor.code, investorName: investor.name, amountCents: input.amountCents, maturedOn: input.maturedOn, note: input.note },
      ipAddress: input.ipAddress,
    });
  });
}

