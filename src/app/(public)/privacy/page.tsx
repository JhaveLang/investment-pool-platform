import { LegalPageContent } from "@/components/public/legal-page";
import { pageMetadata } from "@/i18n/server";

export const generateMetadata = pageMetadata((messages) => messages.site.privacy);

export default function PrivacyPage() {
  return <LegalPageContent page="privacy" />;
}
