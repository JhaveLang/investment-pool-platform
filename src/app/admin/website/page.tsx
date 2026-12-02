import { LegalPageForm } from "@/components/admin/legal-page-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { legalTemplateText } from "@/content/legal";
import { getI18n, pageMetadata } from "@/i18n/server";
import { requireAdmin } from "@/server/auth/guards";
import { listLegalPageSettings } from "@/server/queries/legal-pages";

export const generateMetadata = pageMetadata(messages => messages.nav.websiteSettings);

export default async function WebsiteSettingsPage() {
  await requireAdmin();
  const [{ messages }, pages] = await Promise.all([getI18n(), listLegalPageSettings()]);
  const text = messages.admin.website;
  return <>
    <PageHeader title={messages.nav.websiteSettings} description={text.description} />
    <div className="space-y-5">
      {pages.map(settings => (
        <Card key={settings.page}>
          <CardHeader title={messages.site[settings.page]} icon="file" action={
            <Badge tone={settings.visible ? "success" : "neutral"}>{settings.visible ? text.published : text.hidden}</Badge>
          } />
          <CardContent>
            <LegalPageForm settings={settings} templates={{
              de: legalTemplateText(settings.page, "de"), en: legalTemplateText(settings.page, "en"),
            }} />
          </CardContent>
        </Card>
      ))}
    </div>
  </>;
}
