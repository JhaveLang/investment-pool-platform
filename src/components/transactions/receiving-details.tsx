"use client";

import type { ReactNode } from "react";
import { SITE } from "@/config/site";
import { CopyButton } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { useMessages } from "@/i18n/client";
import { formatIban } from "@/lib/iban";
import { coinLabel } from "@/lib/payment-rails";
import type { ReceivingChannel, ReceivingDetails } from "@/lib/receiving-accounts";

function Row({ label, value, copy, mono = false }: { label: string; value: ReactNode; copy?: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className={mono ? "reference text-sm break-all text-fg" : "text-sm font-medium break-words text-fg"}>{value}</dd>
      </div>
      {copy ? <CopyButton value={copy} label={label} /> : null}
    </div>
  );
}

type ReceivingDetailsBoxProps = {
  channel: ReceivingChannel;
  details: ReceivingDetails | undefined;
  /** The deposit's reference once submitted; before that the box says where it will appear. */
  reference?: string;
  title?: string;
};

/**
 * Where the investor sends a deposit: the pool's bank account with the reference, or the address (and memo) for the
 * chosen coin and network. Without details for this channel, it asks the investor to contact the pool team first.
 */
export function ReceivingDetailsBox({ channel, details, reference, title }: ReceivingDetailsBoxProps) {
  const text = useMessages().receiving;
  if (!details) {
    return (
      <div className="rounded-lg bg-well p-4 text-sm">
        <p className="font-semibold text-fg">{title ?? text.payTitle}</p>
        <p className="mt-1 text-muted">{text.missing}</p>
        <a href={`mailto:${SITE.contactEmail}`} className="mt-2 inline-block text-accent-400 underline">{text.contact}</a>
      </div>
    );
  }
  const referenceRow = <Row label={text.reference} value={reference ?? <span className="font-normal text-muted">{text.referencePending}</span>} copy={reference} mono={Boolean(reference)} />;
  return (
    <section aria-label={title ?? text.payTitle} className="rounded-lg bg-well p-4">
      <p className="flex items-center gap-2 font-display text-[15px] font-semibold text-fg">
        <Icon name={channel === "bank" ? "bank" : "wallet"} className="size-4 text-accent-400" />
        {title ?? text.payTitle}
      </p>
      {reference ? <p className="mt-1 text-sm text-muted">{text.payAfterSubmit}</p> : null}
      <dl className="mt-2 divide-y divide-line">
        {channel === "bank" ? (
          <>
            <Row label={text.recipient} value={details.accountHolder} copy={details.accountHolder ?? undefined} />
            <Row label={text.iban} value={details.iban ? formatIban(details.iban) : "—"} copy={details.iban ?? undefined} mono />
            {details.bic ? <Row label="BIC" value={details.bic} copy={details.bic} mono /> : null}
            {details.bankName ? <Row label={text.bankName.replace(/\s*\(.*\)$/, "")} value={details.bankName} /> : null}
            {referenceRow}
          </>
        ) : (
          <>
            <Row label={text.network} value={coinLabel(channel)} />
            <Row label={text.walletAddress} value={details.walletAddress} copy={details.walletAddress ?? undefined} mono />
            {details.memo ? <Row label={text.memoLabel} value={details.memo} copy={details.memo} mono /> : null}
            {referenceRow}
          </>
        )}
      </dl>
      {channel !== "bank" ? (
        <p className="mt-2 flex gap-2 text-xs text-warn">
          <Icon name="shieldCheck" className="mt-0.5 size-3.5 shrink-0" />
          <span>{text.walletWarning(coinLabel(channel))}{details.memo ? ` ${text.memoWarning}` : ""}</span>
        </p>
      ) : null}
    </section>
  );
}
