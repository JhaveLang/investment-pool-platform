import { LegalPageContent } from "@/components/public/legal-page";
import { pageMetadata } from "@/i18n/server";

export const generateMetadata = pageMetadata((messages) => messages.site.imprint);

export default function ImprintPage() {
  return <LegalPageContent page="imprint" />;
}
