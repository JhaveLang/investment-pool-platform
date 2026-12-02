import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { legalPages, type LegalPageSettings } from "@/server/db/schema";
import { recordAudit } from "./audit";

export async function saveLegalPage(settings: LegalPageSettings, adminId: string, ipAddress: string | null) {
  const { page, revision, bodyDe, bodyEn, visible } = settings;
  return getDb().transaction(async tx => {
    const [saved] = await tx.update(legalPages).set({ bodyDe, bodyEn, visible, revision: sql`${legalPages.revision} + 1` })
      .where(and(eq(legalPages.page, page), eq(legalPages.revision, revision)))
      .returning({ revision: legalPages.revision });
    if (!saved) return null;
    await recordAudit(tx, {
      actorUserId: adminId, action: "website.legal_page_updated", entityType: "legal_page", entityId: page,
      metadata: { visible, revision: saved.revision }, ipAddress,
    });
    return saved.revision;
  });
}
