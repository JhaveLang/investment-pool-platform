import Link from "@/components/ui/navigation-link";
import { ResetPasswordForm } from "@/components/auth/password-reset-forms";
import { getI18n, pageMetadata } from "@/i18n/server";
import { isResetTokenValid } from "@/server/services/password-reset";

export const generateMetadata = pageMetadata((messages) => messages.auth.resetTitle);

export default async function ResetPasswordPage({ params }: PageProps<"/reset-password/[token]">) {
  const { token } = await params;
  const [text, valid] = await Promise.all([getI18n().then((i18n) => i18n.messages.auth), isResetTokenValid(token)]);
  return (
    <>
      <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight text-accent-400">{text.resetTitle}</h1>
      {valid ? (
        <>
          <p className="mt-1.5 mb-6 text-sm text-muted">{text.resetSubtitle}</p>
          <ResetPasswordForm token={token} />
        </>
      ) : (
        <>
          <p role="alert" className="mt-4 rounded-lg bg-well p-3.5 text-sm text-fg">{text.resetLinkInvalid}</p>
          <p className="mt-5 text-center text-sm">
            <Link href="/forgot-password" className="font-semibold text-accent-400 hover:text-accent-300">{text.requestNewLink}</Link>
          </p>
        </>
      )}
      <p className="mt-6 border-t border-line pt-5 text-center text-sm">
        <Link href="/login" className="font-semibold text-accent-400 hover:text-accent-300">{text.twoFactorBack}</Link>
      </p>
    </>
  );
}
