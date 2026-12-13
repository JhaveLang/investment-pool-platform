import { PasswordList } from "@/components/admin/password-list";
import { Alert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import Link from "@/components/ui/navigation-link";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { todayIsoDate } from "@/lib/calendar";
import { requireAdmin } from "@/server/auth/guards";
import { getClientIp } from "@/server/request";
import { listAccessPasswords } from "@/server/services/invitations";

export const generateMetadata = pageMetadata((messages) => messages.invitations.passwordList.title);

/** The owner's password list: name, investor ID and first password of every active investor (until the first sign-in). */
export default async function PasswordListPage() {
  const admin = await requireAdmin();
  const [{ messages }, list] = await Promise.all([
    getI18n(),
    listAccessPasswords({ adminId: admin.id, ipAddress: await getClientIp() }),
  ]);
  const text = messages.invitations.passwordList;

  return (
    <>
      <PageHeader
        title={text.title}
        description={text.subtitle}
        actions={
          <Link href="/admin/investors/access" className={buttonStyles({ variant: "secondary" })}>
            {text.back}
          </Link>
        }
      />
      {!list.keyConfigured ? <Alert tone="error" className="mb-6">{messages.invitations.errors.NO_KEY}</Alert> : null}
      <PasswordList rows={list.rows} fileName={text.fileName(todayIsoDate(), "txt")} />
    </>
  );
}
