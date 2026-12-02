import "server-only";
import { and, asc, eq } from "drizzle-orm";
import type { LegalPage } from "@/lib/legal-pages";
import { getDb } from "@/server/db/client";
import { legalPages } from "@/server/db/schema";

export function listLegalPageSettings() {
  return getDb().select().from(legalPages).orderBy(asc(legalPages.page));
}

export function listPublishedLegalPages() {
  return getDb().select({ page: legalPages.page }).from(legalPages)
    .where(eq(legalPages.visible, true)).orderBy(asc(legalPages.page));
}

export async function getPublishedLegalPage(page: LegalPage) {
  const [document] = await getDb().select({ de: legalPages.bodyDe, en: legalPages.bodyEn }).from(legalPages)
    .where(and(eq(legalPages.page, page), eq(legalPages.visible, true)));
  return document;
}
