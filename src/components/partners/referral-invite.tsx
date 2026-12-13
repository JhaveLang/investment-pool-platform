import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { getI18n } from "@/i18n/server";
import { referralLink } from "@/lib/site";
import { ReferralCopyButton, ReferralShareButton } from "./referral-buttons";

/**
 * The invitation on the Partner tab: the investor's code and link to copy or share. `opening` makes it the page's
 * heading (no partners yet) with the three steps below; otherwise it is the compact panel after the partner list.
 */
export async function ReferralInvite({ code, opening }: { code: string; opening: boolean }) {
  const { messages } = await getI18n();
  const text = messages.partners.referral;
  const link = referralLink(code);
  const Heading = opening ? "h1" : "h2";

  return (
    <>
      <section className="relative isolate overflow-hidden rounded-xl bg-accent-300 p-5 text-white shadow-xl sm:p-7">
        <span aria-hidden className="absolute -top-20 -right-16 -z-10 size-64 rounded-full bg-accent-400 blur-3xl" />
        <span aria-hidden className="absolute -bottom-24 left-1/4 -z-10 size-56 rounded-full bg-indigo/50 blur-3xl" />
        {opening ? (
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-white/70">
            <Icon name="users" className="size-4" />
            {messages.partners.title}
          </p>
        ) : null}
        <Heading className="mt-1 max-w-2xl font-display text-[28px] leading-tight font-bold tracking-tight text-balance sm:text-[34px]">
          {opening ? text.inviteTitle : text.moreTitle}
        </Heading>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-white/80">{opening ? text.inviteText : text.moreText}</p>

        <div className="mt-6 grid gap-3 md:grid-cols-[minmax(0,auto)_minmax(0,1fr)]">
          <div className="flex flex-col rounded-lg border border-white/20 bg-white/5 p-4">
            <p className="text-[13px] text-white/70">{text.codeLabel}</p>
            <p className="mt-2 font-display text-[40px] leading-none font-bold tracking-[0.16em] select-all sm:text-[44px]">{code}</p>
            <ReferralCopyButton value={code} label={text.copyCode} className="mt-4 self-start" />
          </div>
          <div className="flex min-w-0 flex-col rounded-lg border border-white/20 bg-white/5 p-4">
            <p className="text-[13px] text-white/70">{text.linkLabel}</p>
            <p className="mt-2 font-medium break-all text-white select-all">{link.replace(/^https:\/\//, "")}</p>
            <div className="mt-auto flex flex-wrap gap-2 pt-4">
              <ReferralCopyButton value={link} label={text.copyLink} />
              <ReferralShareButton code={code} link={link} />
            </div>
          </div>
        </div>
      </section>

      {opening ? (
        <Card className="p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-fg">{text.stepsTitle}</h2>
          <ol className="mt-4 grid gap-5 sm:grid-cols-3">
            {text.steps.map((step, index) => (
              <li key={step.title} className="flex gap-3 sm:flex-col">
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-accent-400 font-display text-base font-bold text-accent-400">
                  {index + 1}
                </span>
                <div>
                  <p className="font-semibold text-fg">{step.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-col gap-1.5 border-t border-line pt-4 text-xs text-muted">
            <p>{messages.partners.rule}</p>
            <p>{messages.partners.privacy}</p>
          </div>
        </Card>
      ) : null}
    </>
  );
}
