import type { Locale } from "@/i18n/config";
import type { PaymentMethod } from "@/lib/fees";

type FaqFacts = {
  depositMin: string;
  depositMax: string;
  depositsOpen: boolean;
  accrualDays: number;
  lockDays: number;
  payoutDays: number;
  bankFee: string;
  walletFee: string;
  exchangeFee: string;
};

type GuideTopic = {
  title: string;
  summary: string;
  link: string;
  questions: { question: string; answer: string | ((facts: FaqFacts) => string); source?: { label: string; href: string } }[];
};

export const topicIds = ["pool", "returns", "payments"] as const;
type Guide = {
  servicesIntro: string;
  faqLink: string;
  faqTitle: string;
  faqIntro: string;
  topicsLabel: string;
  contactLink: string;
  helpTitle: string;
  helpText: string;
  feesTitle: string;
  feesIntro: string;
  feeMethods: Record<PaymentMethod, string>;
  topics: Record<(typeof topicIds)[number], GuideTopic>;
};


export const payoutGuide = {
  en: [
    { question: "How do I reinvest all rewards?", answer: "Open Withdraw, choose Reinvest only and save. Future rewards stay in the pool. A payout already submitted remains in your request history." },
    { question: "How do I withdraw rewards each month?", answer: "In Withdraw, choose Monthly rewards. Choose one of your saved payout methods (add them under Profile → Payout methods: account holder and IBAN for SEPA, or coin, network and receiving address for a wallet or exchange). Confirm the destination and save. From next month, closing each month creates a payout request for eligible rewards after fees. Requests below €100 or over your limits stay invested." },
    { question: "How do I withdraw a fixed amount monthly?", answer: "Choose Monthly fixed amount in Withdraw. Enter a whole-euro amount, confirm the destination and save. Requests begin next month at the monthly close and go through ordinary payout review." },
    { question: "How do I request a one-time payment?", answer: "Choose One-time payout, enter the amount, then select one of your saved payout methods. Check the fee, confirm where to send the payout and submit. You can use a second IBAN. Both accounts share the €990 monthly SEPA limit. The weekly limit across all payouts is €10,000." },
  ],
  de: [
    { question: "Wie lege ich alle Erträge wieder an?", answer: "Öffnen Sie Auszahlung, wählen Sie Nur wiederanlegen und speichern Sie. Künftige Erträge verbleiben im Pool. Bereits gestellte Anträge bleiben im Verlauf." },
    { question: "Wie lasse ich monatliche Erträge auszahlen?", answer: "Wählen Sie unter Auszahlung die Option Monatliche Erträge. Wählen Sie eine Ihrer gespeicherten Auszahlungsmethoden (unter Profil → Auszahlungsmethoden: Kontoinhaber und IBAN für SEPA bzw. Coin, Netzwerk und Empfangsadresse für Wallet oder Börse). Bestätigen Sie das Ziel und speichern Sie. Ab dem nächsten Monat entsteht beim Monatsabschluss ein Auszahlungsantrag über die verfügbaren Erträge nach Gebühren. Beträge unter 100 € oder oberhalb Ihrer Grenzen bleiben angelegt." },
    { question: "Wie lasse ich monatlich einen Festbetrag auszahlen?", answer: "Wählen Sie Monatlicher Festbetrag, geben Sie den Betrag in vollen Euro ein, bestätigen Sie das Ziel und speichern Sie. Ab dem nächsten Monat wird beim Monatsabschluss ein regulärer Auszahlungsantrag zur Prüfung erstellt." },
    { question: "Wie erhalte ich eine einmalige Auszahlung?", answer: "Wählen Sie Einmalige Auszahlung, geben Sie den Betrag ein und wählen Sie eine Ihrer gespeicherten Auszahlungsmethoden. Prüfen Sie die Gebühr, bestätigen Sie das Ziel und senden Sie den Antrag. Eine zweite IBAN ist möglich. Für beide Konten zusammen gelten 990 € pro Monat und für alle Auszahlungen insgesamt 10.000 € pro Woche." },
  ],
} satisfies Record<Locale, { question: string; answer: string }[]>;

export const investorGuide: Record<Locale, Guide> = {
  en: {
    servicesIntro: "Get to know the pool, follow your monthly results and see how money moves into and out of your account.",
    faqLink: "Browse the FAQs",
    faqTitle: "Frequently asked questions",
    faqIntro: "Find answers about the pool, your statements and everyday account requests.",
    topicsLabel: "On this page",
    contactLink: "Contact the team",
    helpTitle: "A question about your account?",
    helpText: "The pool team can look into a specific booking, statement or payment.",
    feesTitle: "Transfer fees",
    feesIntro: "Your payment method determines the fee. You can review the exact amount before submitting a request.",
    feeMethods: { bank_transfer: "Bank transfer", crypto: "Private crypto wallet", exchange: "Crypto exchange" },
    topics: {
      pool: {
        title: "The investment pool",
        summary: "The pool has reported activities in crypto trading, staking and decentralized finance. Ask the team for the current allocation.",
        link: "Investments and risk",
        questions: [
          { question: "What does the pool invest in?", answer: "The pool has described activities including crypto trading, staking and decentralized finance, as well as earlier lending to local businesses. For the current holdings and the share allocated to each activity, contact the pool team." },
          { question: "What risks should I understand?", answer: "Crypto-asset prices can rise or fall sharply. You can lose part or all of the money you invest. A monthly result shown in your account records a past outcome." },
          { question: "How do I refer someone?", answer: "Copy your referral link under Profile in your account and send it to the person, or give them your investor ID to enter as “Referring investor’s ID” when they register. Once registered, they appear in your profile under “Investors you referred”. The pool team is happy to help with any questions." },
        ],
      },
      returns: {
        title: "Returns and statements",
        summary: "Your monthly result reflects the days your capital participated. Each booking in your transaction history shows how your balance changed.",
        link: "How returns are booked",
        questions: [
          { question: "When do standard-pool returns start?", answer: ({ accrualDays }) => `A deposit starts participating in the pool result ${accrualDays} calendar days after the payment is received. Weekends count toward that period.` },
          { question: "How is my monthly result calculated?", answer: "The pool applies the month’s result to your eligible capital for the days it participated. Your transactions show the amount credited or debited when that month is booked." },
          { question: "Where can I see my statement?", answer: "Sign in and open Transactions to review your bookings and the balance after each one. For a copy of an account statement, contact the billing team through the Contact page." },
        ],
      },
      payments: {
        title: "Deposits and withdrawals",
        summary: "Your account shows the current deposit limits, the amount available for withdrawal and the status of each payment request.",
        link: "Limits, fees and payouts",
        questions: [
          ...payoutGuide["en"],
          { question: "How do I make a deposit, and what are the limits?", answer: ({ depositsOpen, depositMin, depositMax }) => depositsOpen
            ? `You can request a standard-pool deposit between ${depositMin} and ${depositMax}. Sign in, open Deposit, enter the amount and choose a payment method. For SEPA, the first deposit is €800–€1,000 and subsequent deposits are €100–€1,000. The principal cap is €80,000 per investor. After you submit, the page shows where to send the money (the pool’s bank account or the address for your coin) with your reference; use that reference when you pay. You can open these payment details again from your list of deposits.`
            : "New standard-pool deposits are currently paused. You can still see the status of earlier requests in your account." },
          { question: "What fees apply?", answer: ({ bankFee, walletFee, exchangeFee }) => `The platform fee is ${bankFee} for a bank transfer, ${walletFee} for a private crypto wallet and ${exchangeFee} for an exchange. A deposit fee comes out of the amount received. For a withdrawal, the form shows the total debit, including the fee, before you submit.` },
          { question: "When can I withdraw my deposit?", answer: ({ lockDays }) => `Standard-pool deposits unlock ${lockDays} days after receipt. Your dashboard shows the next release date and how much you can withdraw today. Booked returns are available subject to funds reserved for pending requests or bookings.` },
          { question: "How do I request a payout?", answer: ({ payoutDays }) => `Open Withdraw in your account, choose the amount and one of your saved payout methods. Check the fee and submit the request. The standard payout period is ${payoutDays} days from the request.` },
        ],
      },
    },
  },
  de: {
    servicesIntro: "Lernen Sie den Pool kennen, verfolgen Sie Ihre Monatsergebnisse und erfahren Sie, wie Ein- und Auszahlungen ablaufen.",
    faqLink: "Zu den häufigen Fragen",
    faqTitle: "Häufig gestellte Fragen",
    faqIntro: "Antworten zu den Anlagen des Pools, Ihren Abrechnungen und den Abläufen rund um Ihr Konto.",
    topicsLabel: "Auf dieser Seite",
    contactLink: "Team kontaktieren",
    helpTitle: "Eine Frage zu Ihrem Konto?",
    helpText: "Das Pool-Team hilft Ihnen bei einzelnen Buchungen, Abrechnungen und Zahlungen.",
    feesTitle: "Gebühren nach Zahlungsweg",
    feesIntro: "Die Gebühr richtet sich nach Ihrem Zahlungsweg. Den genauen Betrag sehen Sie vor dem Absenden Ihres Antrags.",
    feeMethods: { bank_transfer: "Banküberweisung", crypto: "Private Krypto-Wallet", exchange: "Kryptobörse" },
    topics: {
      pool: {
        title: "Der Investmentpool",
        summary: "Der Pool hat über Kryptohandel, Staking und dezentrale Finanzanwendungen berichtet. Die aktuelle Gewichtung erfahren Sie beim Team.",
        link: "Anlagen und Risiken",
        questions: [
          { question: "Worin investiert der Pool?", answer: "Der Pool hat unter anderem Kryptohandel, Staking und dezentrale Finanzanwendungen sowie frühere Darlehen an lokale Unternehmen beschrieben. Die aktuelle Zusammensetzung und Gewichtung der Anlagen erfahren Sie beim Pool-Team." },
          { question: "Welche Risiken bestehen?", answer: "Die Preise von Kryptowerten können stark schwanken. Ein teilweiser oder vollständiger Verlust des eingesetzten Kapitals ist möglich. Ein verbuchtes Monatsergebnis zeigt die Entwicklung des jeweiligen vergangenen Monats." },
          { question: "Wie empfehle ich jemanden weiter?", answer: "Kopieren Sie in Ihrem Konto unter Profil Ihren Empfehlungslink und senden Sie ihn der Person, oder nennen Sie ihr Ihre Anleger-ID, die sie bei der Registrierung als „ID des werbenden Anlegers“ einträgt. Nach der Registrierung erscheint sie in Ihrem Profil unter „Von Ihnen geworbene Anleger“. Bei Fragen hilft Ihnen das Pool-Team gerne weiter." },
        ],
      },
      returns: {
        title: "Renditen und Abrechnungen",
        summary: "Für Ihr Monatsergebnis zählen die Tage, an denen Ihr Kapital am Pool teilgenommen hat. Unter Transaktionen sehen Sie, wie jede Buchung Ihren Kontostand verändert hat.",
        link: "So wird das Ergebnis verbucht",
        questions: [
          { question: "Ab wann nimmt meine Einzahlung am Ergebnis teil?", answer: ({ accrualDays }) => `Eine Einzahlung im Standard-Pool nimmt ab ${accrualDays} Kalendertagen nach Zahlungseingang am Ergebnis teil. Samstage und Sonntage zählen mit.` },
          { question: "Wie wird mein Monatsergebnis berechnet?", answer: "Für das Monatsergebnis zählt Ihr teilnahmeberechtigtes Kapital an den einzelnen Tagen des Monats. Nach der Buchung sehen Sie die Gutschrift oder Belastung unter Transaktionen." },
          { question: "Wo finde ich meinen Kontoauszug?", answer: "Unter Transaktionen sehen Sie Ihre Buchungen und den jeweiligen Kontostand. Eine Kopie Ihrer Abrechnung können Sie über die Kontaktseite beim Abrechnungsteam anfordern." },
        ],
      },
      payments: {
        title: "Ein- und Auszahlungen",
        summary: "In Ihrem Konto sehen Sie die aktuellen Einzahlungsgrenzen, Ihr auszahlbares Guthaben und den Bearbeitungsstand jeder Zahlung.",
        link: "Grenzen, Gebühren und Fristen",
        questions: [
          ...payoutGuide["de"],
          { question: "Wie zahle ich ein und welche Grenzen gelten?", answer: ({ depositsOpen, depositMin, depositMax }) => depositsOpen
            ? `Einzahlungen im Standard-Pool sind zwischen ${depositMin} und ${depositMax} pro Antrag möglich. Öffnen Sie nach der Anmeldung die Seite Einzahlung und wählen Sie Betrag und Zahlungsweg. Bei SEPA gelten 800–1.000 € für neue und 100–1.000 € für bestehende Anleger. Die Obergrenze für das Anlagekapital beträgt 80.000 € pro Person. Nach dem Absenden zeigt die Seite, wohin Sie das Geld senden (das Bankkonto des Pools oder die Adresse für Ihren Coin), zusammen mit Ihrer Referenz; geben Sie diese Referenz bei der Zahlung an. Die Zahlungsdaten können Sie jederzeit in Ihrer Einzahlungsliste wieder öffnen.`
            : "Neue Einzahlungen im Standard-Pool sind derzeit pausiert. Den Status früherer Anträge sehen Sie weiterhin in Ihrem Konto." },
          { question: "Welche Gebühren fallen an?", answer: ({ bankFee, walletFee, exchangeFee }) => `Die Plattformgebühr beträgt ${bankFee} bei Banküberweisungen, ${walletFee} bei privaten Krypto-Wallets und ${exchangeFee} bei Kryptobörsen. Bei Einzahlungen wird die Gebühr vom Eingangsbetrag abgezogen. Bei Auszahlungen sehen Sie die gesamte Belastung einschließlich Gebühr vor dem Absenden.` },
          { question: "Wann kann ich meine Einzahlung auszahlen lassen?", answer: ({ lockDays }) => `Einzahlungen im Standard-Pool werden ${lockDays} Tage nach Zahlungseingang frei. Die Übersicht zeigt die nächste Freigabe und den aktuell auszahlbaren Betrag. Gebuchte Renditen stehen zur Verfügung, soweit das Guthaben nicht für Anträge oder Buchungen reserviert ist.` },
          { question: "Wie beantrage ich eine Auszahlung?", answer: ({ payoutDays }) => `Öffnen Sie Auszahlung in Ihrem Konto, wählen Sie den Betrag und eine Ihrer gespeicherten Auszahlungsmethoden. Prüfen Sie die Gebühr und senden Sie den Antrag ab. Die reguläre Auszahlungsfrist beträgt ${payoutDays} Tage ab Antragstellung.` },
        ],
      },
    },
  },
};
