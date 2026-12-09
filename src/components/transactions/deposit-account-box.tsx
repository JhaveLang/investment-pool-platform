"use client";

import type { ReactNode } from "react";
import { SITE } from "@/config/site";
import { CopyButton } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { useMessages } from "@/i18n/client";
import { AccountLogo } from "./account-logo";
import { QrCode } from "@/components/ui/qr-code";
import { buttonStyles } from "@/components/ui/button";
import { giroCodePayload, walletLink } from "@/lib/payment-links";
import { paymentReference, type DepositAccount } from "@/lib/deposit-accounts";
import { formatIban } from "@/lib/iban";
import { coinLabel } from "@/lib/payment-rails";

/** One labelled detail with a copy button, as in the payment details (also used for the standing-order details). */
export function DetailRow({ label, value, copy, mono = false }: { label: string; value: ReactNode; copy?: string | null; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className={mono ? "reference text-sm wrap-anywhere text-fg" : "text-sm font-medium break-words text-fg"}>{value}</dd>
      </div>
      {copy ? <CopyButton value={copy} label={label} /> : null}
    </div>
  );
}

type DepositAccountBoxProps = {
  account: DepositAccount | undefined;
  /** The deposit's reference once submitted; before that the box says where it will appear. */
  reference?: string;
  /** The amount the investor sends, once submitted; with the reference it fills the GiroCode for banking apps. */
  amountCents?: number;
};

/**
 * Where the investor sends a deposit: the chosen pool account (bank details with BIC, or the coin's address and memo),
 * its note, and the reference to quote. Without an account, it asks the investor to contact the pool team first.
 */
export function DepositAccountBox({ account, reference, amountCents }: DepositAccountBoxProps) {
  const text = useMessages().receiving;
  if (!account) {
    return (
      <div className="rounded-lg bg-well p-4 text-sm">
        <p className="font-semibold text-fg">{text.payTitle}</p>
        {reference ? <p className="mt-1 text-muted">{text.reference}: <span className="reference text-fg">{reference}</span></p> : null}
        <p className="mt-1 text-muted">{text.missing}</p>
        <a href={`mailto:${SITE.contactEmail}`} className="mt-2 inline-block text-accent-400 underline">{text.contact}</a>
      </div>
    );
  }
  // The reference to write on the transfer: the account's own text first, if it has one ("Private Zahlung EZ-…").
  const quoted = reference ? paymentReference(account, reference) : undefined;
  const pending = account.referencePrefix ? text.referencePendingWithPrefix(account.referencePrefix) : text.referencePending;
  const referenceRow = <DetailRow label={text.reference} value={quoted ?? <span className="font-normal text-muted">{pending}</span>} copy={quoted} mono={Boolean(quoted)} />;
  return (
    <section aria-label={text.payTitle} className="@container rounded-lg bg-well p-4">
      <p className="flex items-center gap-2 font-display text-[15px] font-semibold text-fg">
        <AccountLogo account={account} className="size-6" />
        {text.payTitle}
      </p>
      <p className="mt-1 text-sm text-muted">{text.toAccount(account.label)}{reference ? ` · ${text.payAfterSubmit}` : ""}</p>
      {account.note ? <p className="mt-1 text-xs text-subtle">{account.note}</p> : null}
      {/* Wide enough (e.g. the payment window on a computer): details on the left, the QR code on the right. */}
      <div className="grid gap-x-6 @2xl:grid-cols-[minmax(0,1fr)_auto]">
      <dl className="mt-2 min-w-0 divide-y divide-line">
        {account.kind === "bank" ? (
          <>
            <DetailRow label={text.recipient} value={account.accountHolder} copy={account.accountHolder} />
            {account.iban
              ? <DetailRow label={text.iban} value={formatIban(account.iban)} copy={account.iban} mono />
              : <DetailRow label={text.accountNumberLabel} value={account.accountNumber} copy={account.accountNumber} mono />}
            {account.bic ? <DetailRow label="BIC / SWIFT" value={account.bic} copy={account.bic} mono /> : null}
            {account.bankName ? <DetailRow label={text.bankLabel} value={account.bankName} /> : null}
            {referenceRow}
          </>
        ) : (
          <>
            <DetailRow label={text.network} value={account.asset ? coinLabel(account.asset) : "—"} />
            <DetailRow label={text.walletAddress} value={account.walletAddress} copy={account.walletAddress} mono />
            {account.memo ? <DetailRow label={text.memoLabel} value={account.memo} copy={account.memo} mono /> : null}
            {referenceRow}
          </>
        )}
      </dl>
      <PayInApp account={account} reference={reference} amountCents={amountCents} />
      </div>
      {account.kind === "wallet" && account.asset ? (
        <p className="mt-2 flex gap-2 text-xs text-warn">
          <Icon name="shieldCheck" className="mt-0.5 size-3.5 shrink-0" />
          <span>{text.walletWarning(coinLabel(account.asset))}{account.memo ? ` ${text.memoWarning}` : ""}</span>
        </p>
      ) : null}
    </section>
  );
}

/**
 * Lets the investor's own app fill in the payment: a GiroCode (EPC QR) that banking apps scan, once amount and
 * reference are known, for an IBAN account; for a coin, a QR of the address and, where the coin has its own payment
 * link, a button that opens the wallet app. International account numbers have no such standard.
 */
function PayInApp({ account, reference, amountCents }: Pick<DepositAccountBoxProps, "reference" | "amountCents"> & { account: DepositAccount }) {
  const text = useMessages().receiving;
  if (account.kind === "bank") {
    if (!account.iban) return null;
    const giroCode = reference && amountCents ? giroCodePayload({
      name: account.accountHolder ?? "", iban: account.iban, bic: account.bic, amountCents, reference: paymentReference(account, reference),
    }) : null;
    if (!giroCode) return <p className="mt-3 text-xs text-muted @2xl:max-w-56">{text.giroCodeAfterSubmit}</p>;
    return (
      <div className="mt-3 border-t border-line pt-3 @2xl:mt-2 @2xl:w-56 @2xl:border-t-0 @2xl:border-l @2xl:pt-0 @2xl:pl-6">
        <p className="text-sm font-semibold text-fg">{text.payWithBankApp}</p>
        <p className="mt-1 mb-2 text-xs text-muted">{text.giroCodeHint}</p>
        <QrCode value={giroCode} label={text.giroCodeLabel} download={{ fileName: `girocode-${reference}.png`, label: text.saveQr }} />
      </div>
    );
  }
  if (!account.walletAddress || !account.asset) return null;
  const link = walletLink(account.asset, account.walletAddress);
  return (
    <div className="mt-3 border-t border-line pt-3 @2xl:mt-2 @2xl:w-56 @2xl:border-t-0 @2xl:border-l @2xl:pt-0 @2xl:pl-6">
      <p className="text-sm font-semibold text-fg">{text.payWithWallet}</p>
      <p className="mt-1 mb-2 text-xs text-muted">{text.walletQrHint}</p>
      <div className="flex flex-wrap items-end gap-4">
        <QrCode value={link ?? account.walletAddress} label={text.walletQrLabel} />
        {link ? <a href={link} className={buttonStyles({ size: "sm" })}>{text.openWallet}</a> : null}
      </div>
    </div>
  );
}
