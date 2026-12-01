import { PublicPageHeader } from "@/components/public/public-page-header";
import { publicContainer } from "@/components/public/site-layout";
import { payoutGuide } from "@/content/investor-guide";
import { getI18n, pageMetadata } from "@/i18n/server";
import { cn } from "@/lib/cn";

export const generateMetadata = pageMetadata((messages) => messages.investorOptions.guide);

export default async function InvestorGuidePage() {
  const { messages, locale } = await getI18n();
  return (
    <>
      <PublicPageHeader title={messages.investorOptions.guide} />
      <div className={cn(publicContainer, "py-8 sm:py-12")}>
        <div className="max-w-prose space-y-8">
          {payoutGuide[locale].map(({ question, answer }) => (
            <section key={question}>
              <h2 className="font-display text-xl font-semibold text-accent-300">{question}</h2>
              <p className="mt-2 leading-relaxed text-muted">{answer}</p>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
