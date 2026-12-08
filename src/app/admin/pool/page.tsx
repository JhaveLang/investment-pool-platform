import { PoolSettingsForm } from "@/components/admin/pool-settings-form";
import { DepositAccountsManager } from "@/components/admin/deposit-accounts-manager";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { requireAdmin } from "@/server/auth/guards";
import { getPoolSettings } from "@/server/queries/pool-settings";
import { listDepositAccounts, listUsedDepositAccountIds } from "@/server/queries/deposit-accounts";

export const generateMetadata = pageMetadata((messages) => messages.admin.pool.title);

export default async function AdminPoolPage() {
  await requireAdmin();
  const [{ messages, format }, { updatedAt, ...settings }, depositAccounts, usedIds] = await Promise.all([
    getI18n(), getPoolSettings(), listDepositAccounts(), listUsedDepositAccountIds(),
  ]);
  const text = messages.admin.pool;
  const state = settings.depositsOpen ? "open" : "closed";

  return (
    <>
      <PageHeader title={text.title} description={text.subtitle} />
      {/* From laptop width (1280px): settings in a 30% column on the left, deposit accounts in the remaining 70%; stacked below that. */}
      <div className="grid items-start gap-6 xl:grid-cols-[3fr_7fr]">
        <Card className="w-full min-w-0">
          <CardHeader
            title={text.settingsTitle}
            description={text.lastChanged(format.dateTime(updatedAt))}
            icon="bank"
            action={
              <Badge tone={state === "open" ? "success" : "warning"}>{text.states[state]}</Badge>
            }
          />
          <CardContent>
            <PoolSettingsForm settings={settings} />
          </CardContent>
        </Card>
        <Card className="w-full min-w-0">
          <CardHeader title={messages.receiving.title} description={messages.receiving.description} icon="wallet" />
          <CardContent>
            <DepositAccountsManager accounts={depositAccounts} usedIds={[...usedIds]} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
