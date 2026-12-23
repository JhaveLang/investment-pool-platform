import Link from "@/components/ui/navigation-link";
import { ForgotPasswordForm } from "@/components/auth/password-reset-forms";
import { getI18n, pageMetadata } from "@/i18n/server";

export const generateMetadata = pageMetadata((messages) => messages.auth.forgotTitle);

export default async function ForgotPasswordPage() {
  const text = (await getI18n()).messages.auth;
  return (
    <>
      <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight text-accent-400">{text.forgotTitle}</h1>
      <p className="mt-1.5 mb-6 text-sm text-muted">{text.forgotSubtitle}</p>
      <ForgotPasswordForm />
      <p className="mt-6 border-t border-line pt-5 text-center text-sm">
        <Link href="/login" className="font-semibold text-accent-400 hover:text-accent-300">{text.twoFactorBack}</Link>
      </p>
    </>
  );
}
