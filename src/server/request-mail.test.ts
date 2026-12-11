import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAdminNotification, listInvestorsForNotification } from "./queries/notifications";
import { sendPaymentMethodMail, sendRegistrationMail, sendInvestorUpdateMail, sendRequestMail, sendTransferReceipts, testOnlyTransport } from "./request-mail";

type TestMessage = { to: string[]; subject: string; text: string };
const sendMail = vi.hoisted(() => vi.fn<(mail: TestMessage) => Promise<{ rejected: string[] }>>());
vi.mock("server-only", () => ({}));
vi.mock("nodemailer", () => ({ createTransport: () => ({ sendMail }) }));
vi.mock("./queries/notifications", () => ({ getAdminNotification: vi.fn(), listInvestorsForNotification: vi.fn() }));

const request = {
  reference: "EZ-321",
  amountCents: 100_000,
  feeCents: 2_000,
  method: "bank_transfer",
  createdAt: new Date("2026-05-01T12:00:00Z"),
} as const;
const investor = { email: "first@example.com", fullName: "First Investor", investorCode: "I-321" };

beforeEach(() => {
  // These tests describe the live system; outside production every email goes to a test address (see the last test).
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("MAIL_TEST_RECIPIENT", "");
  vi.stubEnv("SMTP_HOST", "smtp.example.com");
  vi.stubEnv("SMTP_PORT", "587");
  vi.stubEnv("SMTP_USER", "pool@example.com");
  vi.stubEnv("SMTP_PASSWORD", "test");
  vi.stubEnv("MAIL_FROM", "pool@example.com");
  vi.stubEnv("ADMIN_NOTIFICATION_EMAIL", "");
  sendMail.mockReset().mockResolvedValue({ rejected: [] });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it.each([
  ["Eva Partner", "06ES02", "Geworben von Eva Partner (06ES02)"],
  [null, null, "Ohne Empfehlung"],
])("emails admins the registered client and original referral (%s)", async (referralName, referralCode, detail) => {
  vi.stubEnv("ADMIN_NOTIFICATION_EMAIL", "team@example.com, second@example.com");
  vi.mocked(getAdminNotification).mockResolvedValueOnce({
    id: 8, type: "auth.registered", createdAt: request.createdAt.toISOString(),
    investorId: "new-user", investorName: investor.fullName, investorCode: investor.investorCode,
    referralName, referralCode, amountCents: null, reference: null,
  });
  await sendRegistrationMail(8);
  expect(sendMail).toHaveBeenCalledExactlyOnceWith({
    to: ["team@example.com", "second@example.com"],
    subject: `Neuer Anleger · ${investor.investorCode}`,
    text: `${investor.fullName} (${investor.investorCode}) · ${detail}`,
  });
});

it("delivers a deposit receipt to the investor when the admin list is empty", async () => {
  await sendRequestMail("deposit", request, investor);
  expect(sendMail).toHaveBeenCalledTimes(1);
  expect(sendMail).toHaveBeenCalledWith({
    to: [investor.email],
    subject: "Einzahlungsanfrage eingegangen",
    text: expect.stringContaining("Anleger-ID: I-321"),
  });
  const [{ text }] = sendMail.mock.calls[0];
  // No reference number in emails (team decision, 11 December 2026).
  expect(text).not.toContain("EZ-321");
  expect(text).toContain(`Guten Tag ${investor.fullName},`);
  expect(text).toMatch(/Betrag: 1\.000,00\s€/);
  expect(text).toMatch(/Eingang: 01\.05\.2026, 14:00/);
  expect(text).toContain("Zahlungsweg: B · Bank (SEPA)");
  expect(text).toContain("Zahlungseingang");
  expect(text).toContain("weiteres Kapital einzahlen");
  expect(text).toContain("Gebühr und Mindestlaufzeit");
  expect(text).toMatch(/Mit freundlichen Grüßen\nIhr Team von Bitcoin Magazin Pool$/);
});

it("delivers an investor receipt even when SMTP rejects the separate admin alert", async () => {
  vi.stubEnv("ADMIN_NOTIFICATION_EMAIL", "team@example.com");
  vi.spyOn(console, "error").mockImplementation(() => {});
  sendMail.mockImplementation(async ({ to }) => {
    if (to.includes("team@example.com")) throw new Error("Rejected");
    return { rejected: [] };
  });
  await sendRequestMail("withdrawal", { ...request, reference: "AZ-321" }, investor);
  const messages = sendMail.mock.calls.map(([mail]) => mail);
  expect(messages.map(({ to }) => to)).toEqual([[investor.email], ["team@example.com"]]);
  expect(messages[0].subject).toBe("Auszahlungsantrag eingegangen");
  expect(messages[1].subject).toBe("Neue Auszahlungsanfrage");
  for (const message of messages) expect(message.text).not.toContain("AZ-321");
  expect(messages[0].text).toContain("Gesamtbelastung bei Freigabe:");
  expect(messages[0].text).toContain("Status Ihres Antrags");
  expect(messages[0].text).not.toContain("weiteres Kapital einzahlen");
  expect(messages[1].text).not.toContain("weiteres Kapital einzahlen");
  expect(messages[0].text).not.toContain("team@example.com");
});

it("still alerts the team when an investor who signs in by ID has no email for a receipt", async () => {
  vi.stubEnv("ADMIN_NOTIFICATION_EMAIL", "team@example.com");
  await sendRequestMail("deposit", request, { ...investor, email: null });
  expect(sendMail).toHaveBeenCalledExactlyOnceWith({
    to: ["team@example.com"],
    subject: "Neue Einzahlung",
    text: expect.stringContaining(`Anleger: ${investor.fullName} (keine E-Mail-Adresse hinterlegt)`),
  });
});

it("sends monthly updates as individual messages with each recipient's own ID and signed amount", async () => {
  const event = {
    id: 7,
    type: "returns.booked",
    createdAt: request.createdAt.toISOString(),
    reference: null,
    month: "2026-04",
  } as const;
  vi.mocked(listInvestorsForNotification).mockResolvedValueOnce([
    { ...investor, userId: "first", notification: { ...event, amountCents: 2_000 } },
    { userId: "second", email: "second@example.com", investorCode: "I-432", notification: { ...event, amountCents: -800 } },
  ]);
  await sendInvestorUpdateMail(event.id);
  expect(listInvestorsForNotification).toHaveBeenCalledWith(event.id);
  const messages = sendMail.mock.calls.map(([mail]) => mail);
  expect(messages.map(({ to }) => to)).toEqual([[investor.email], ["second@example.com"]]);
  expect(messages[0].text).toContain("Anleger-ID: I-321");
  expect(messages[0].subject).toBe("Monatsrendite verbucht · April 2026");
  expect(messages[0].text).toContain("+20,00");
  expect(messages[0].text).toContain("weiteres Kapital einzahlen");
  expect(messages[1].text).toContain("Anleger-ID: I-432");
  expect(messages[1].text).toMatch(/−.*8,00/);
  expect(messages[1].text).toContain("Buchungen");
  expect(messages[1].text).not.toContain("weiteres Kapital einzahlen");
});

it.each([
  ["deposit.reconciled", "weiteres Kapital einzahlen"],
  ["deposit.rejected", "Kontakt"],
  ["withdrawal.approved", "Auszahlungsdetails"],
  ["withdrawal.rejected", "Kontakt"],
] as const)("includes a relevant next step for %s", async (type, nextStep) => {
  const reference = type.startsWith("deposit.") ? "EZ-321" : "AZ-321";
  vi.mocked(listInvestorsForNotification).mockResolvedValueOnce([{
    ...investor,
    userId: "first",
    notification: {
      id: 8, type, reference, amountCents: 10_000, createdAt: request.createdAt.toISOString(), month: null,
    },
  }]);
  await sendInvestorUpdateMail(8);
  const [{ subject, text }] = sendMail.mock.calls[0];
  expect(`${subject}\n${text}`).not.toContain(reference);
  expect(text).toContain(`Anleger-ID: ${investor.investorCode}`);
  expect(text).toContain(nextStep);
  if (type !== "deposit.reconciled") expect(text).not.toContain("weiteres Kapital einzahlen");
});

const transferReceipt = {
  reference: "AZ-EXAMPLE1", amountCents: 12550,
  sender: { code: "INV-001", email: "sender@example.com" },
  recipient: { code: "INV-002", email: "recipient@example.com" },
};

it("sends two private German receipts with the booked amount and no reference number", async () => {
  await sendTransferReceipts(transferReceipt);
  const messages = sendMail.mock.calls.map(([mail]) => mail);
  expect(messages).toHaveLength(2);
  for (const [index, title] of ["gesendet", "erhalten"].entries()) {
    const message = messages[index];
    expect(message.to).toEqual([index ? transferReceipt.recipient.email : transferReceipt.sender.email]);
    expect(message.subject).toContain(title);
    expect(`${message.subject}\n${message.text}`).not.toContain(transferReceipt.reference);
    expect(message.text).toMatch(/125,50\s*€/);
    expect(message.text).toContain(index ? "INV-001" : "INV-002");
    expect(message.text).not.toContain("@");
  }
});

it("still sends the available receipt for an investor pair with one missing email", async () => {
  await sendTransferReceipts({ ...transferReceipt, sender: { ...transferReceipt.sender, email: null } });
  expect(sendMail).toHaveBeenCalledTimes(1);
  expect(sendMail.mock.calls[0][0].to).toEqual([transferReceipt.recipient.email]);
});

it("alerts the investor in German, with the destination masked, when a payout method is added", async () => {
  await sendPaymentMethodMail({
    kind: "added",
    investor: { email: "first@example.com", fullName: "First Investor", investorCode: "I-321" },
    method: { method: "bank_transfer", asset: null, destination: "DE89 •••• 3000" },
  });
  expect(sendMail).toHaveBeenCalledTimes(1);
  const [{ to, subject, text }] = sendMail.mock.calls[0];
  expect(to).toEqual(["first@example.com"]);
  expect(subject).toBe("Neue Auszahlungsmethode gespeichert");
  expect(text).toContain("Konto: DE89 •••• 3000");
  expect(text).toContain("Anleger-ID: I-321");
  expect(text).toContain("nicht selbst vorgenommen");
  expect(text).not.toMatch(/DE89370400440532013000/);
});

it("sends no payout-method alert to an investor without an email address", async () => {
  await sendPaymentMethodMail({
    kind: "removed",
    investor: { email: null, fullName: "No Mail", investorCode: "01SK04" },
    method: { method: "crypto", asset: "BTC", destination: "bc1qxy…0wlh" },
  });
  expect(sendMail).not.toHaveBeenCalled();
});

it("outside production sends every email only to the developer's test address, and nothing without one", async () => {
  const send = vi.fn(async (mail: unknown) => mail);
  const transport = { sendMail: send } as unknown as Parameters<typeof testOnlyTransport>[0];
  const wrapped = testOnlyTransport(transport, "tester@example.test");
  await wrapped?.sendMail({ to: ["investor@example.com"], cc: "team@example.com", subject: "Einzahlung bestätigt", text: "…" });
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    to: "tester@example.test", cc: undefined, subject: "[TEST → investor@example.com] Einzahlung bestätigt",
  }));
  expect(testOnlyTransport({ sendMail: vi.fn() } as unknown as Parameters<typeof testOnlyTransport>[0], undefined)).toBeNull();
});

it("sends to the test address only whenever one is set, even in a production build", async () => {
  vi.stubEnv("MAIL_TEST_RECIPIENT", "tester@example.test");
  vi.stubEnv("ADMIN_NOTIFICATION_EMAIL", "team@example.com");
  await sendRequestMail("withdrawal", request, investor);
  const recipients = sendMail.mock.calls.map(([mail]) => mail.to);
  expect(recipients.length).toBeGreaterThan(0);
  for (const to of recipients) expect(to).toBe("tester@example.test");
});
