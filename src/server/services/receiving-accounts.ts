import "server-only";
import { eq } from "drizzle-orm";
import { maskReceiving, RECEIVING_CHANNELS, sameReceivingDetails, type ReceivingChannel, type ReceivingDetails } from "@/lib/receiving-accounts";
import { getDb } from "@/server/db/client";
import { receivingAccounts } from "@/server/db/schema";
import { recordAudit } from "./audit";

export type ReceivingChange = { channel: ReceivingChannel; from: string | null; to: string | null };

/**
 * Saves the pool's receiving accounts (a missing channel is removed) in one transaction and logs each changed channel
 * with its old and new details masked. Returns the changes, empty when nothing changed.
 */
export async function saveReceivingAccounts(input: {
  accounts: Partial<Record<ReceivingChannel, ReceivingDetails | null>>;
  adminId: string;
  ipAddress: string | null;
}): Promise<ReceivingChange[]> {
  return getDb().transaction(async (tx) => {
    const current = await tx.select().from(receivingAccounts).for("update");
    const byChannel = new Map(current.map((row) => [row.channel, row]));
    const changes: ReceivingChange[] = [];
    for (const channel of RECEIVING_CHANNELS) {
      const previous = byChannel.get(channel) ?? null;
      const next = input.accounts[channel] ?? null;
      if (sameReceivingDetails(previous, next)) continue;
      if (next) {
        const values = { ...next, updatedByUserId: input.adminId, updatedAt: new Date() };
        await tx.insert(receivingAccounts).values({ channel, ...values })
          .onConflictDoUpdate({ target: receivingAccounts.channel, set: values });
      } else {
        await tx.delete(receivingAccounts).where(eq(receivingAccounts.channel, channel));
      }
      changes.push({ channel, from: maskReceiving(previous), to: maskReceiving(next) });
    }
    if (changes.length) {
      await recordAudit(tx, {
        actorUserId: input.adminId, action: "pool.receiving_updated", entityType: "pool",
        metadata: { changes }, ipAddress: input.ipAddress,
      });
    }
    return changes;
  });
}
