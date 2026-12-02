import { notFound } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/cn";
import type { LegalPage } from "@/lib/legal-pages";
import { getPublishedLegalPage } from "@/server/queries/legal-pages";
import { PublicPageHeader } from "./public-page-header";
import { publicContainer } from "./site-layout";

export async function LegalPageContent({ page }: { page: LegalPage }) {
  const [{ messages, locale }, document] = await Promise.all([getI18n(), getPublishedLegalPage(page)]);
  if (!document) notFound();
  const language = document[locale] ? locale : locale === "de" ? "en" : "de";
  return <>
    <PublicPageHeader title={messages.site[page]} />
    <div className={cn(publicContainer, "py-10 sm:py-14")}>
      <article lang={language} className="max-w-prose space-y-4 text-[15px] leading-relaxed text-muted">
        {document[language].split(/\r?\n\s*\n/).map((paragraph, index) => (
          <p key={index} className="whitespace-pre-wrap wrap-anywhere">{paragraph}</p>
        ))}
      </article>
    </div>
  </>;
}
