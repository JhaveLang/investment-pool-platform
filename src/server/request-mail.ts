import "server-only";
import { createTransport, type SendMailOptions } from "nodemailer";
import { paymentLabel } from "@/lib/payment-rails";
import { z } from "zod";
import { de } from "@/i18n/messages/de";
import { formatIsoDate, getFormatter } from "@/lib/format";
import { describeRegistration, describeInvestorNotification, type InvestorNotification } from "@/lib/notifications";
import { payoutDeadline } from "@/lib/returns";
import type { SessionUser } from "./auth/session";
import type { Deposit, SavingsPlan } from "./db/schema";
import { getAdminNotification, listInvestorsForNotification } from "./queries/notifications";

type RequestSummary = Pick<Deposit, "reference" | "amountCents" | "feeCents" | "method" | "createdAt"> & { asset?: string | null };

const depositInvitation =
  `Wenn Sie weiteres Kapital einzahlen möchten, wählen Sie in Ihrem Konto unter „${de.nav.moveMoney}“ den Menüpunkt „${de.nav.deposit}“. ` +
  "Wenn Einzahlungen möglich sind, sehen Sie nach Eingabe des Betrags die Gebühr und Mindestlaufzeit.";
const investorSignoff = `Mit freundlichen Grüßen\nIhr Team von ${de.app.name}`;

function investorNextStep(update: InvestorNotification): string {
  switch (update.type) {
    case "deposit.reconciled":
      return `Unter „${de.nav.transactions}“ sehen Sie die Gutschrift und Ihren neuen Kontostand.\n\n${depositInvitation}`;
    case "deposit.rejected":
    case "withdrawal.rejected":
      return "Bei Fragen erreichen Sie unser Team über die Seite „Kontakt“.";
    case "withdrawal.approved":
      return `Ihre Auszahlungsdetails finden Sie unter „${de.nav.moveMoney}“ → „${de.nav.withdraw}“.`;
    case "returns.booked": {
      const history = `Unter „${de.nav.transactions}“ sehen Sie die Buchung und Ihren neuen Kontostand.`;
      return (update.amountCents ?? 0) > 0 ? `${history}\n\n${depositInvitation}` : history;
    }
  }
}

const settings = z.object({
  host: z.string().min(1),
  port: z.coerce.number().int().min(1).max(65535),
  user: z.string().min(1),
  password: z.string().min(1),
  from: z.email(),
});

export function getMailTransport() {
  const env = process.env;
  if (!env.SMTP_HOST && !env.ADMIN_NOTIFICATION_EMAIL) return null;

  const config = settings.safeParse({
    host: env.SMTP_HOST?.trim(),
    port: env.SMTP_PORT || 587,
    user: env.SMTP_USER?.trim(),
    password: env.SMTP_PASSWORD,
    from: (env.MAIL_FROM || env.SMTP_USER)?.trim(),
  });
  if (!config.success) {
    const fields = config.error.issues.map((issue) => issue.path.join(".")).join(", ");
    console.error("[mail] Invalid SMTP settings:", fields);
    return null;
  }

  const { host, port, user, password, from } = config.data;
  const transport = createTransport(
    {
      host, port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass: password },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    },
    { from },
  );
  // A test address always wins (also for a locally built app, which runs as "production"); the live site has none.
  const testRecipient = env.MAIL_TEST_RECIPIENT?.trim();
  if (env.NODE_ENV === "production" && !testRecipient) return transport;
  return testOnlyTransport(transport, testRecipient);
}

/**
 * Outside production (a local copy runs with the real mailbox) every email goes to the developer's test address
 * instead, its subject naming the original recipients; without `MAIL_TEST_RECIPIENT` nothing is sent at all. So a
 * test never writes to an investor or the team.
 */
export function testOnlyTransport(transport: ReturnType<typeof createTransport>, testRecipient: string | undefined) {
  if (!testRecipient) {
    console.info("[mail] Not sent: outside production, emails go only to MAIL_TEST_RECIPIENT, which isn't set.");
    return null;
  }
  const send = transport.sendMail.bind(transport) as (options: SendMailOptions) => ReturnType<typeof transport.sendMail>;
  transport.sendMail = ((options: SendMailOptions) => {
    const original = [options.to].flat().filter(Boolean).map(String).join(", ");
    const subject = original === testRecipient ? options.subject : `[TEST → ${original}] ${options.subject ?? ""}`;
    return send({ ...options, to: testRecipient, cc: undefined, bcc: undefined, subject });
  }) as typeof transport.sendMail;
  return transport;
}

async function deliver(
  transport: NonNullable<ReturnType<typeof getMailTransport>>,
  recipients: string[],
  subject: string,
  text: string,
  eventId: string | number,
) {
  const addresses = z.array(z.email()).min(1).safeParse(recipients);
  if (!addresses.success) {
    console.error("[mail] Invalid recipient for", eventId);
    return;
  }
  try {
    const result = await transport.sendMail({ to: addresses.data, subject, text });
    if (result.rejected.length) console.error("[mail] Some recipients were rejected for", eventId);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : "SMTP_ERROR";
    console.error("[mail] Delivery failed:", eventId, code);
  }
}

function adminRecipients() {
  return [...new Set((process.env.ADMIN_NOTIFICATION_EMAIL ?? "").split(",").map(email => email.trim()).filter(Boolean))];
}

/** Email the same committed registration shown in the admin bell, including when no admin is signed in. */
export async function sendRegistrationMail(eventId: number): Promise<void> {
  const team = adminRecipients();
  if (!team.length) return;
  const transport = getMailTransport();
  if (!transport) return;
  const registration = await getAdminNotification(eventId);
  if (registration?.type !== "auth.registered") return;

  const subject = [de.notifications.types["auth.registered"], registration.investorCode].filter(Boolean).join(" · ");
  await deliver(transport, team, subject, describeRegistration(registration, de.notifications), eventId);
}

/** Where an investor's emails go: their own address, or the one they share with another account. */
function mailbox(investor: { email: string | null; sharedEmail?: string | null }): string | null {
  return investor.email ?? investor.sharedEmail ?? null;
}

/** Called only after a new deposit or withdrawal has committed. */
export async function sendRequestMail(
  kind: "deposit" | "withdrawal",
  request: RequestSummary,
  investor: Pick<SessionUser, "fullName" | "email" | "sharedEmail" | "investorCode">,
): Promise<void> {
  const transport = getMailTransport();
  if (!transport) return;
  const format = getFormatter("de");
  const deposit = kind === "deposit";
  const title = deposit ? "Neue Einzahlung" : "Neue Auszahlungsanfrage";
  const { amountCents, feeCents, reference, createdAt, method } = request;
  const details = [
    `${de.profile.investorCode}: ${investor.investorCode ?? "—"}`,
    `Eingang: ${format.dateTime(createdAt)} (Berlin)`,
    `Betrag: ${format.currency(amountCents)}`,
    `Zahlungsweg: ${paymentLabel(de.paymentMethods, method, request.asset)}`,
    `Gebühr: ${format.currency(feeCents)}`,
    deposit ? `Gutschrift nach Bestätigung: ${format.currency(amountCents - feeCents)}`
      : `Gesamtbelastung bei Freigabe: ${format.currency(amountCents + feeCents)}`,
  ];
  const lines = [title, `Anleger: ${investor.fullName} (${mailbox(investor) ?? "keine E-Mail-Adresse hinterlegt"})`, ...details];
  if (!deposit) {
    lines.push(`Auszahlung fällig bis: ${format.calendarDate(payoutDeadline(formatIsoDate(createdAt)))}`);
  }
  lines.push("", `Bitte prüfen Sie die Anfrage im Adminbereich unter ${deposit ? "Einzahlungen" : "Auszahlungen"}.`);

  const receiptTitle = deposit ? "Einzahlungsanfrage eingegangen" : "Auszahlungsantrag eingegangen";
  const receipt = [
    `Guten Tag ${investor.fullName},`,
    "",
    deposit
      ? "Ihre Einzahlungsanfrage ist bei uns eingegangen. Wir bestätigen sie nach Prüfung des Zahlungseingangs und informieren Sie per E-Mail über das Ergebnis."
      : "Wir haben Ihren Auszahlungsantrag erhalten. Der Auszahlungsbetrag und die anfallende Gebühr sind auf Ihrem Konto reserviert. Sobald wir den Antrag geprüft haben, erhalten Sie eine E-Mail.",
    "",
    ...details,
    "",
    deposit ? depositInvitation : `Den Status Ihres Antrags finden Sie unter „${de.nav.moveMoney}“ → „${de.nav.withdraw}“.`,
    "",
    investorSignoff,
  ];
  const team = adminRecipients();
  // Investors without any address get no receipt; the team is still notified.
  const address = mailbox(investor);
  const deliveries = address
    ? [deliver(transport, [address], receiptTitle, receipt.join("\n"), reference)]
    : [];
  if (team.length) {
    deliveries.push(deliver(transport, team, title, lines.join("\n"), reference));
  }
  await Promise.all(deliveries);
}

/** Tells the team that a client set up or deleted a savings plan (standing order at their own bank). */
export async function sendSavingsPlanMail(
  kind: "created" | "deleted",
  plan: Pick<SavingsPlan, "code" | "amountCents" | "dayOfMonth" | "reference" | "startsOn">,
  investor: Pick<SessionUser, "fullName" | "investorCode">,
): Promise<void> {
  const team = adminRecipients();
  if (!team.length) return;
  const transport = getMailTransport();
  if (!transport) return;
  const format = getFormatter("de");
  const title = kind === "created" ? "Sparplan eingerichtet" : "Sparplan gelöscht";
  const lines = [
    title,
    `Anleger: ${investor.fullName} (${investor.investorCode ?? "—"})`,
    `Sparplan: ${plan.code}`,
    `Betrag: ${format.currency(plan.amountCents)} monatlich am ${plan.dayOfMonth}.`,
    `Verwendungszweck: ${plan.reference}`,
    kind === "created"
      ? `Erste Ausführung: ${format.calendarDate(plan.startsOn)}`
      : "Der Dauerauftrag bei der Bank des Anlegers kann trotzdem weiterlaufen; eingehende Zahlungen lassen sich unter Sparpläne erfassen.",
    "",
    "Übersicht im Adminbereich unter Sparpläne.",
  ];
  await deliver(transport, team, `${title} · ${plan.code}`, lines.join("\n"), plan.code);
}

/** Tells the team that an investor reports having sent the money for a pending deposit, so they look for it. */
export async function sendPaymentReportedMail(
  deposit: RequestSummary,
  investor: Pick<SessionUser, "fullName" | "email" | "investorCode">,
): Promise<void> {
  const team = adminRecipients();
  if (!team.length) return;
  const transport = getMailTransport();
  if (!transport) return;
  const format = getFormatter("de");
  const lines = [
    "Zahlung gemeldet",
    `Anleger: ${investor.fullName} (${investor.investorCode ?? "—"}) meldet, das Geld überwiesen zu haben.`,
    `Betrag: ${format.currency(deposit.amountCents)}`,
    `Zahlungsweg: ${paymentLabel(de.paymentMethods, deposit.method, deposit.asset)}`,
    `Eingebucht: ${format.dateTime(deposit.createdAt)} (Berlin)`,
    "",
    "Bitte prüfen Sie den Zahlungseingang und bestätigen Sie die Einzahlung im Adminbereich unter Einzahlungen.",
  ];
  await deliver(transport, team, "Zahlung gemeldet", lines.join("\n"), deposit.reference);
}

/** Each account owner gets a private copy of their own committed in-app update. */
export async function sendInvestorUpdateMail(auditLogId: number): Promise<void> {
  const transport = getMailTransport();
  if (!transport) return;
  const updates = await listInvestorsForNotification(auditLogId);
  const format = getFormatter("de");
  // A monthly posting can notify many investors. Bound concurrent SMTP connections.
  const batchSize = 5;
  for (let start = 0; start < updates.length; start += batchSize) {
    await Promise.all(updates.slice(start, start + batchSize).map(({ email, investorCode, notification }) => {
      if (!email) return;
      const title = de.liveUpdates.types[notification.type];
      const detail = describeInvestorNotification(notification, de.liveUpdates, format);
      const period = notification.month ? format.month(notification.month) : null;
      const subject = [title, period].filter(Boolean).join(" · ");
      const body = [detail, `${de.profile.investorCode}: ${investorCode ?? "—"}`, investorNextStep(notification), investorSignoff];
      return deliver(transport, [email], subject, body.join("\n\n"), auditLogId);
    }));
  }
}

type ReceiptContact = { email: string | null; code: string };

export async function sendTransferReceipts(receipt: {
  sender: ReceiptContact; recipient: ReceiptContact; amountCents: number; reference: string;
}): Promise<void> {
  const transport = getMailTransport();
  if (!transport) return;
  const { sender, recipient, amountCents, reference } = receipt;
  const details = [
    `Betrag: ${getFormatter("de").currency(amountCents)}`,
    `Von Anleger-ID: ${sender.code}`,
    `An Anleger-ID: ${recipient.code}`,
  ];
  const copies = [
    { to: sender.email, title: "Umbuchung gesendet", message: "Wir haben den Betrag von Ihrem Anlegerkonto abgebucht." },
    { to: recipient.email, title: "Umbuchung erhalten", message: "Wir haben den Betrag Ihrem Anlegerkonto gutgeschrieben." },
  ];
  await Promise.all(copies.map(({ to, title, message }) => {
    if (!to) return;
    const body = [message, "", ...details, "", investorSignoff].join("\n");
    return deliver(transport, [to], title, body, reference);
  }));
}

/**
 * Security alert after an investor added or removed a payout method: German, like every automated email, with the
 * destination masked. Sent only when an email address is on file.
 */
export async function sendPaymentMethodMail(change: {
  kind: "added" | "removed";
  investor: { email: string | null; sharedEmail?: string | null; fullName: string; investorCode: string | null };
  method: { method: "bank_transfer" | "crypto" | "exchange"; asset: string | null; destination: string };
}): Promise<void> {
  const transport = getMailTransport();
  const address = mailbox(change.investor);
  if (!transport || !address) return;
  const added = change.kind === "added";
  const title = added ? "Neue Auszahlungsmethode gespeichert" : "Auszahlungsmethode entfernt";
  const body = [
    `Guten Tag ${change.investor.fullName},`,
    "",
    added
      ? "in Ihrem Anlegerkonto wurde eine neue Auszahlungsmethode gespeichert. Auszahlungen können ab sofort auch an dieses Konto gehen."
      : "in Ihrem Anlegerkonto wurde eine Auszahlungsmethode entfernt.",
    "",
    `${de.profile.investorCode}: ${change.investor.investorCode ?? "—"}`,
    `Zahlungsweg: ${paymentLabel(de.paymentMethods, change.method.method, change.method.asset)}`,
    `Konto: ${change.method.destination}`,
    `Zeitpunkt: ${getFormatter("de").dateTime(new Date())} (Berlin)`,
    "",
    "Falls Sie diese Änderung nicht selbst vorgenommen haben, ändern Sie bitte sofort Ihr Passwort und kontaktieren Sie uns.",
    "",
    investorSignoff,
  ];
  await deliver(transport, [address], title, body.join("\n"), `payment-method:${change.kind}`);
}

/**
 * The "Passwort vergessen" link, in German like every automated email. Goes only to the address on file for the
 * account; the link works once, for `minutes` minutes.
 */
export async function sendPasswordResetMail(reset: { address: string; fullName: string; investorCode: string | null; link: string; minutes: number }): Promise<void> {
  const transport = getMailTransport();
  if (!transport) return;
  const body = [
    `Guten Tag ${reset.fullName},`,
    "",
    `für Ihr Anlegerkonto${reset.investorCode ? ` (${de.profile.investorCode}: ${reset.investorCode})` : ""} wurde ein neues Passwort angefordert. Über diesen Link legen Sie ein neues Passwort fest:`,
    "",
    reset.link,
    "",
    `Der Link ist ${reset.minutes} Minuten gültig und kann einmal verwendet werden. Danach melden Sie sich mit Ihrem neuen Passwort an.`,
    "",
    "Falls Sie kein neues Passwort angefordert haben, können Sie diese E-Mail ignorieren: Ihr Passwort bleibt unverändert.",
    "",
    investorSignoff,
  ];
  await deliver(transport, [reset.address], `Neues Passwort für ${de.app.name}`, body.join("\n"), "password-reset");
}

const DEPOSIT_ACCOUNT_ACTIONS = {
  added: "hinzugefügt", updated: "geändert", activated: "aktiviert", deactivated: "deaktiviert", deleted: "gelöscht",
} as const;

/**
 * Alerts the admin team when a deposit account is added, changed, shown or hidden, or deleted, so a change nobody made
 * (e.g. from a stolen admin session) is noticed before investors pay to it. Details are masked, as everywhere in emails.
 */
export async function sendDepositAccountMail(change: {
  adminName: string;
  action: keyof typeof DEPOSIT_ACCOUNT_ACTIONS;
  account: string;
  previous?: string;
}): Promise<void> {
  const team = adminRecipients();
  const transport = getMailTransport();
  if (!team.length || !transport) return;
  const body = [
    `Ein Empfangskonto für Einzahlungen wurde ${DEPOSIT_ACCOUNT_ACTIONS[change.action]}.`,
    "",
    ...(change.previous ? [`Vorher: ${change.previous}`, `Jetzt: ${change.account}`] : [`Konto: ${change.account}`]),
    "",
    `Von: ${change.adminName}`,
    `Zeitpunkt: ${getFormatter("de").dateTime(new Date())} (Berlin)`,
    "",
    "Falls niemand im Team diese Änderung vorgenommen hat, prüfen Sie die Konten sofort unter Admin → Pool und ändern Sie das Admin-Passwort.",
  ];
  await deliver(transport, team, `Empfangskonto ${DEPOSIT_ACCOUNT_ACTIONS[change.action]}`, body.join("\n"), `deposit-account:${change.action}`);
}
