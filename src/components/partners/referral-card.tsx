import { Icon } from "@/components/ui/icon";
import { getI18n } from "@/i18n/server";
import { referralLink } from "@/lib/site";
import { ReferralCopyButton, ReferralShareButton } from "./referral-buttons";

/**
 * The sidebar's referral card above the pool rules: the investor's code, large. Copy and Share both hand out the whole
 * registration link, which opens the form with the code filled in.
 */
export async function ReferralCard({ code }: { code: string }) {
  const { messages } = await getI18n();
  const text = messages.partners.referral;
  return (
    <section aria-label={text.codeLabel} className="relative isolate overflow-hidden rounded-lg bg-accent-300 p-3.5 text-white">
      <span aria-hidden className="absolute -top-12 -right-10 -z-10 size-32 rounded-full bg-accent-400 blur-2xl" />
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-white/75">{text.codeLabel}</p>
        <Icon name="users" className="size-4 text-white/60" />
      </div>
      <p className="mt-1.5 font-display text-[28px] leading-none font-bold tracking-[0.14em] select-all">{code}</p>
      <p className="mt-2 text-xs leading-snug text-white/75">{text.cardHint}</p>
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        <ReferralCopyButton value={referralLink(code)} label={text.copyShort} />
        <ReferralShareButton code={code} link={referralLink(code)} label={text.shareShort} />
      </div>
    </section>
  );
}
