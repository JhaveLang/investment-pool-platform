import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
// Relative import: drizzle-kit loads this file without the "@/" path alias.
import { PAYMENT_METHODS } from "../../lib/fees";
import { LEGAL_PAGE_KEYS } from "../../lib/legal-pages";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const userRoleEnum = pgEnum("user_role", ["investor", "admin"]);

export const ledgerEntryTypeEnum = pgEnum("ledger_entry_type", [
  "deposit",
  "withdrawal",
  "deposit_reversal",
  "withdrawal_reversal",
  "deposit_fee",
  "withdrawal_fee",
  "monthly_return",
  "promo_return",
  "promo_transfer",
  "promo_principal_return",
  "transfer_in",
  "transfer_out",
  "partner_commission",
  "opening_balance",
  /** A manual correction of partner commission already booked (± amount); carries no source, the audit log holds why. */
  "commission_correction",
  /** A Fix-Pool run outside the platform ends and is paid into the account ("Ablauf Fix-Pool", `fixPoolMaturities`). */
  "fix_pool_maturity",
]);

export const paymentMethodEnum = pgEnum("payment_method", PAYMENT_METHODS);

export const depositStatusEnum = pgEnum("deposit_status", ["pending", "reconciled", "rejected"]);

export const withdrawalStatusEnum = pgEnum("withdrawal_status", ["pending", "approved", "rejected"]);
export const promoBookingStatusEnum = pgEnum("promo_booking_status", ["pending", "booked", "rejected", "matured"]);

export type AuditAction =
  | "auth.registered"
  | "waitlist.applied"
  | "waitlist.approved"
  | "auth.login"
  | "auth.login_failed"
  | "auth.logout"
  | "deposit.created"
  | "deposit.payment_reported"
  | "savings_plan.created"
  | "savings_plan.deleted"
  | "savings_plan.order_confirmed"
  | "invitation.credentials_created"
  | "invitation.sent"
  | "invitation.exported"
  | "invitation.passwords_viewed"
  | "invitation.passwords_downloaded"
  | "email_template.created"
  | "email_template.updated"
  | "email_template.activated"
  | "email_template.deleted"
  | "email_template.test_sent"
  | "deposit.reconciled"
  | "deposit.rejected"
  | "deposit.value_date_corrected"
  | "withdrawal.requested"
  | "withdrawal.approved"
  | "withdrawal.rejected"
  | "returns.booked"
  | "transfer.booked"
  | "partner.assigned"
  | "partner.removed"
  | "partner_commission.booked"
  | "payout.plan_changed"
  | "payment_method.added"
  | "payment_method.removed"
  | "payment_method.holder_added"
  | "payment_method.address_added"
  | "opening_balance.booked"
  | "fix_pool_maturity.booked"
  | "pool.receiving_updated"
  | "deposit_account.added"
  | "deposit_account.updated"
  | "deposit_account.status_changed"
  | "deposit_account.deleted"
  | "payout.plan_skipped"
  | "report.exported"
  | "auth.password_changed"
  | "auth.password_reset_requested"
  | "auth.password_reset"
  | "auth.two_factor_enabled"
  | "auth.two_factor_disabled"
  | "auth.two_factor_failed"
  | "auth.password_change_failed"
  | "user.updated"
  | "user.starter_accessed"
  | "user.password_reset"
  | "user.created"
  | "user.deactivated"
  | "user.activated"
  | "auth.login_blocked"
  | "news.created"
  | "news.updated"
  | "news.deleted"
  | "pool.settings_updated"
  | "website.legal_page_updated"
  | "promotion.created"
  | "promotion.updated"
  | "promotion.maturity_paid"
  | "promo_booking.requested"
  | "promo_booking.processed"
  | "promo_booking.rejected"
  | "promo_booking.confirmation_sent"
  | "promo_booking.matured";

// ---------------------------------------------------------------------------
// Shared column helpers
// ---------------------------------------------------------------------------

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** Money is always stored as integer cents to avoid floating point rounding. */
const cents = (columnName: string) => bigint(columnName, { mode: "number" });

// ---------------------------------------------------------------------------
// Identity & sessions
// ---------------------------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).unique(),
    /**
     * An address this investor shares with another account (a spouse, a partner, their own second account). Emails go
     * there; it is never a login name, so the investor signs in with the investor ID. Only for accounts without `email`.
     */
    sharedEmail: varchar("shared_email", { length: 255 }),
    /** Public investor ID like 01GR01 or INV-0042, editable by the admin; null only for non-investors. */
    investorCode: varchar("investor_code", { length: 20 }).unique("users_investor_code_unique"),
    passwordHash: text("password_hash"),
    fullName: varchar("full_name", { length: 120 }).notNull(),
    /** With the country code ("+49 177 1234567"), asked at registration since 23.12.2026; older accounts may have none. */
    phone: varchar("phone", { length: 32 }),
    role: userRoleEnum("role").notNull().default("investor"),
    createdAt: createdAt(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    /** Set while an admin has deactivated the investor: no sign-in, no sessions. Their money is untouched. */
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    /** Two-factor sign-in (authenticator app), switched on by the user; null secret = off. Base32 TOTP secret. */
    totpSecret: varchar("totp_secret", { length: 64 }),
    /** A secret shown during set-up, kept until the user confirms it with a code. */
    totpPendingSecret: varchar("totp_pending_secret", { length: 64 }),
    /** The last 30-second step a code was accepted for; an older or equal step is refused (no reuse). */
    totpLastStep: bigint("totp_last_step", { mode: "number" }),
  },
  (table) => [
    // Same rule as INVESTOR_CODE_PATTERN in src/lib/investor-code.ts.
    check("users_investor_code_format", sql`${table.investorCode} ~ '^[A-Z0-9-]{6,20}$'`),
    check("users_investor_code_required", sql`${table.role} <> 'investor' OR ${table.investorCode} IS NOT NULL`),
    check("users_admin_credentials", sql`${table.role} <> 'admin' OR (${table.email} IS NOT NULL AND ${table.passwordHash} IS NOT NULL)`),
    check("users_only_investors_deactivated", sql`${table.role} = 'investor' OR ${table.deactivatedAt} IS NULL`),
    check("users_one_email_kind", sql`${table.email} IS NULL OR ${table.sharedEmail} IS NULL`),
  ],
);

/** Encrypted admin-issued passwords only, retired by a database trigger when the password changes or on deactivation. */
export const investorStarters = pgTable("investor_starters", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  ciphertext: text("ciphertext").notNull(),
});

/**
 * The go-live email with each investor's sign-in details. The password itself lives only as the encrypted starter
 * (`investor_starters`), which the database removes when the password changes or the investor is deactivated.
 */
export const investorInvitations = pgTable(
  "investor_invitations",
  {
    userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
    /** When the random first password for the email was created. */
    credentialsCreatedAt: timestamp("credentials_created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set while a send run delivers the email; a claim older than a few minutes (an aborted run) may be taken again. */
    sendingAt: timestamp("sending_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    sentTo: varchar("sent_to", { length: 255 }),
    attempts: integer("attempts").notNull().default(0),
    lastError: varchar("last_error", { length: 120 }),
  },
  (table) => [index("investor_invitations_sent_at_idx").on(table.sentAt)],
);

export type InvestorInvitation = typeof investorInvitations.$inferSelect;

/**
 * Email templates the team edits in the admin: plain text with [Name], [ID] and [Passwort], which the system fills in
 * for each investor. Exactly one is active; the Online-Zugang mailing sends that one.
 */
export const emailTemplates = pgTable(
  "email_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** For the team only, e.g. "Online-Zugang (Josef, 11.12.)"; investors see the subject. */
    name: varchar("name", { length: 120 }).notNull(),
    subject: varchar("subject", { length: 200 }).notNull(),
    body: text("body").notNull(),
    active: boolean("active").notNull().default(false),
    /** Raised on every save, so two admins editing at once can't overwrite each other unnoticed. */
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => [uniqueIndex("email_templates_one_active").on(table.active).where(sql`${table.active}`)],
);

export type EmailTemplate = typeof emailTemplates.$inferSelect;

/** The running number in first passwords (investor ID + 000, 001, 002 …); never reused, even after a rollback. */
export const accessPasswordNumbers = pgSequence("access_password_numbers", { startWith: 0, minValue: 0, increment: 1 });

/**
 * A "Passwort vergessen" link (owner's request, 23 December 2026): only the hash of the emailed token is stored. It
 * works once and for an hour; a new request replaces it, and setting the password deletes all of the user's links.
 */
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: varchar("id", { length: 64 }).primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (table) => [index("password_reset_tokens_user_idx").on(table.userId)]);

/**
 * The second sign-in step for a user with two-factor on: the password was right, the code is still due. Only the hash
 * of the cookie token is stored; it lasts a few minutes and allows a few attempts.
 */
export const twoFactorChallenges = pgTable("two_factor_challenges", {
  id: varchar("id", { length: 64 }).primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: createdAt(),
}, (table) => [index("two_factor_challenges_user_idx").on(table.userId)]);

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 hash of the random cookie token; the raw token is never stored. */
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id),
    /** Denormalised running balance; always equals the sum of the account's ledger entries. */
    balanceCents: cents("balance_cents").notNull().default(0),
    currency: char("currency", { length: 3 }).notNull().default("EUR"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("accounts_balance_non_negative", sql`${table.balanceCents} >= 0`)],
);


export const waitingListApplications = pgTable("waiting_list_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  fullName: varchar("full_name", { length: 120 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  referrerAccountId: uuid("referrer_account_id").references(() => accounts.id),
  createdAt: createdAt(),
}, (table) => [index("waiting_list_arrival_idx").on(table.createdAt, table.id)]);

/** Published statement cells stay verbatim so blank or malformed values remain distinguishable from zero. */
export type PublishedStatementMonth = {
  balanceDate: string;
  opening: string;
  earned: string | null;
};

export const publishedAccountStatements = pgTable("published_account_statements", {
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  latestBalanceDate: date("latest_balance_date").notNull(),
  sourceCode: varchar("source_code", { length: 20 }).notNull(),
  sourceUrl: text("source_url").notNull(),
  months: jsonb("months").$type<PublishedStatementMonth[]>().notNull(),
  notes: text("notes").notNull(),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.accountId, table.latestBalanceDate] })]);

/**
 * An investor's balance carried over from the former Konten page, booked once as real money (see
 * docs/superpowers/specs/2026-12-09-opening-balances-design.md). It earns from `balanceDate`, is never locked, and the
 * statement shows it on the day before. Append-only.
 */
export const openingBalances = pgTable("opening_balances", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull().unique("opening_balances_account_unique").references(() => accounts.id),
  /** The published balance date, always the 1st of a month (e.g. 2026-12-01). */
  balanceDate: date("balance_date", { mode: "string" }).notNull(),
  amountCents: cents("amount_cents").notNull(),
  sourceCode: varchar("source_code", { length: 20 }).notNull(),
  sourceUrl: text("source_url").notNull(),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (table) => [
  check("opening_balances_amount_positive", sql`${table.amountCents} > 0`),
  check("opening_balances_first_of_month", sql`extract(day from ${table.balanceDate}) = 1`),
]);

/**
 * "Ablauf Fix-Pool": a Fix-Pool (Fixed Income) the owner ran outside the platform ends, and its payout is credited to
 * the account. Only the payout is booked here (one ledger line, no fee). It earns from its maturity day, as on the
 * owner's Konten page, e.g. 18.12. → 13/31 of December (`accrualStart` in src/server/queries/accrual.ts).
 */
export const fixPoolMaturities = pgTable("fix_pool_maturities", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  amountCents: cents("amount_cents").notNull(),
  maturedOn: date("matured_on", { mode: "string" }).notNull(),
  /** Where the figure comes from, e.g. the Konten note "+500 (18.12. Ablauf Fix-Pool)". */
  note: varchar("note", { length: 300 }),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (table) => [
  check("fix_pool_maturities_amount_positive", sql`${table.amountCents} > 0`),
  index("fix_pool_maturities_account_idx").on(table.accountId),
]);

/**
 * Where investors can send deposits, managed by the admin (Pool page): bank accounts (IBAN, or account number with BIC
 * and bank) and wallet addresses per coin (with memo / tag). Investors choose one for their method and coin; the deposit
 * keeps the choice. Inactive accounts are hidden from investors; an account a deposit used can't be deleted.
 */
export const depositAccounts = pgTable("deposit_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: varchar("kind", { length: 8 }).$type<"bank" | "wallet">().notNull(),
  /** Shown to investors, e.g. "EU-SEPA-Konto" or "USDT (BEP20)". */
  label: varchar("label", { length: 80 }).notNull(),
  accountHolder: varchar("account_holder", { length: 120 }),
  iban: varchar("iban", { length: 34 }),
  accountNumber: varchar("account_number", { length: 34 }),
  bic: varchar("bic", { length: 11 }),
  bankName: varchar("bank_name", { length: 120 }),
  asset: varchar("asset", { length: 24 }),
  walletAddress: varchar("wallet_address", { length: 128 }),
  memo: varchar("memo", { length: 64 }),
  /** Optional hint for investors, e.g. "max. 1.100 € pro Monat". */
  note: varchar("note", { length: 300 }),
  /** The bank's logo uploaded by the admin, as a data URL (PNG, JPEG, WebP or SVG, at most 64 KB); wallets use the coin's logo. */
  logo: text("logo"),
  /** Optional text the payment reference starts with, e.g. "Private Zahlung" → "Private Zahlung EZ-AB12CD34". */
  referencePrefix: varchar("reference_prefix", { length: 40 }),
  /** Optional deposit range: only deposits of at least / at most this amount are offered this account. */
  minAmountCents: bigint("min_amount_cents", { mode: "number" }),
  maxAmountCents: bigint("max_amount_cents", { mode: "number" }),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
  updatedByUserId: uuid("updated_by_user_id").notNull().references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check(
    "deposit_accounts_details",
    sql`(${table.kind} = 'bank' and ${table.accountHolder} is not null and num_nonnulls(${table.iban}, ${table.accountNumber}) = 1
      and (${table.accountNumber} is null or (${table.bic} is not null and ${table.bankName} is not null))
      and ${table.asset} is null and ${table.walletAddress} is null and ${table.memo} is null)
    or (${table.kind} = 'wallet' and ${table.asset} is not null and ${table.walletAddress} is not null
      and ${table.accountHolder} is null and ${table.iban} is null and ${table.accountNumber} is null and ${table.bic} is null and ${table.bankName} is null)`,
  ),
  check(
    "deposit_accounts_amount_range",
    sql`(${table.minAmountCents} is null or ${table.minAmountCents} > 0) and (${table.maxAmountCents} is null or ${table.maxAmountCents} > 0)
      and (${table.minAmountCents} is null or ${table.maxAmountCents} is null or ${table.minAmountCents} <= ${table.maxAmountCents})`,
  ),
]);

/** Fixed-return offer terms used to validate enrollments and calculate maturity credits. */
export const promoOffers = pgTable(
  "promo_offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 100 }).notNull(),
    bookingFrom: date("booking_from", { mode: "string" }),
    bookingUntil: date("booking_until", { mode: "string" }),
    minDepositCents: cents("min_deposit_cents").notNull(),
    maxDepositCents: cents("max_deposit_cents").notNull(),
    termMonths: integer("term_months").notNull(),
    totalReturnBps: integer("total_return_bps").notNull(),
    details: text("details").notNull().default(""),
    visible: boolean("visible").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("promo_offers_visible_booking_idx").on(table.visible, table.bookingUntil),
    check("promo_offers_name_length", sql`char_length(${table.name}) between 1 and 100`),
    check("promo_offers_deposit_limits", sql`${table.minDepositCents} > 0 and ${table.minDepositCents} <= ${table.maxDepositCents}`),
    check("promo_offers_term_months", sql`${table.termMonths} between 1 and 120`),
    check("promo_offers_return_range", sql`${table.totalReturnBps} between 0 and 10000`),
    check("promo_offers_details_length", sql`char_length(${table.details}) <= 2000`),
  ],
);

/** A requested transfer from the standard pool into a fixed-return promo. */
export const promoBookings = pgTable(
  "promo_bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id").notNull().references(() => accounts.id),
    promoOfferId: uuid("promo_offer_id").notNull().references(() => promoOffers.id),
    promoName: varchar("promo_name", { length: 100 }).notNull(),
    amountCents: cents("amount_cents").notNull(),
    termMonths: integer("term_months").notNull(),
    totalReturnBps: integer("total_return_bps").notNull(),
    reference: varchar("reference", { length: 32 }).notNull().unique(),
    idempotencyKey: uuid("idempotency_key").notNull(),
    status: promoBookingStatusEnum("status").notNull().default("pending"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    /** The start the investor chose instead of "after the 7-day processing" (null): processed on or after this day. */
    startOn: date("start_on", { mode: "string" }),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    maturityOn: date("maturity_on", { mode: "string" }),
    confirmationSentAt: timestamp("confirmation_sent_at", { withTimezone: true }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
    reviewNote: varchar("review_note", { length: 500 }),
  },
  (table) => [
    uniqueIndex("promo_bookings_account_idempotency_idx").on(table.accountId, table.idempotencyKey),
    index("promo_bookings_status_requested_idx").on(table.status, table.requestedAt),
    check("promo_bookings_amount_whole_euros", sql`${table.amountCents} > 0 and ${table.amountCents} % 100 = 0`),
    check("promo_bookings_term_months", sql`${table.termMonths} between 1 and 120`),
    check("promo_bookings_return_range", sql`${table.totalReturnBps} between 1 and 10000`),
    check("promo_bookings_processed_fields", sql`(${table.status} in ('booked', 'matured')) = (${table.processedAt} is not null) and (${table.status} in ('booked', 'matured')) = (${table.maturityOn} is not null)`),
    check("promo_bookings_confirmation_after_request", sql`${table.confirmationSentAt} is null or ${table.confirmationSentAt} >= ${table.requestedAt}`),
  ],
);


/**
 * A client's savings plan ("Sparplan"): a standing order set up at their own bank that sends the same amount every
 * month. The account to pay into and the full payment reference are saved at setup, because the bank order is fixed.
 * Deleting only ends the plan here (soft delete); it never touches deposits already booked or the order at the bank.
 */
export const savingsPlans = pgTable(
  "savings_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id").notNull().references(() => accounts.id),
    amountCents: cents("amount_cents").notNull(),
    /** Execution day of the standing order, 1–28, so it exists in every month. */
    dayOfMonth: integer("day_of_month").notNull(),
    /** Fixed code of the plan, e.g. "SP-AB12CD34". */
    code: varchar("code", { length: 16 }).notNull().unique(),
    /** The exact payment reference for the standing order, e.g. "Private Zahlung" (the account's text, no plan number). */
    reference: varchar("reference", { length: 64 }).notNull(),
    depositAccountId: uuid("deposit_account_id").notNull().references(() => depositAccounts.id),
    /** First execution date. */
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    createdAt: createdAt(),
    /** When the client confirmed they set up the standing order at their bank ("Ich habe den Dauerauftrag eingerichtet"). */
    orderConfirmedAt: timestamp("order_confirmed_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    check("savings_plans_amount_positive", sql`${table.amountCents} > 0`),
    check("savings_plans_day_range", sql`${table.dayOfMonth} between 1 and 28`),
    /** One active plan per account. */
    uniqueIndex("savings_plans_one_active_idx").on(table.accountId).where(sql`${table.deletedAt} is null`),
    index("savings_plans_deposit_account_idx").on(table.depositAccountId),
  ],
);

export const deposits = pgTable(
  "deposits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    /** Amount the investor sends (gross). */
    amountCents: cents("amount_cents").notNull(),
    method: paymentMethodEnum("method").notNull(),
    asset: varchar("asset", { length: 24 }),
    /** Full name of the person whose bank account or wallet sends the money (required from 18.12.2026; none before). */
    payerName: varchar("payer_name", { length: 120 }),
    /** The pool account the investor chose to send this deposit to (none for older deposits). */
    /** When the investor said they sent the money ("Ich habe das Geld überwiesen"); the deposit stays pending until the admin confirms receipt. */
    paymentReportedAt: timestamp("payment_reported_at", { withTimezone: true }),
    /** Set for a standing-order payment booked by the admin from a savings plan ("Eingang erfassen"). */
    savingsPlanId: uuid("savings_plan_id").references((): AnyPgColumn => savingsPlans.id),
    depositAccountId: uuid("deposit_account_id").references(() => depositAccounts.id),
    /** Taken from the amount received (bank 2 %, exchange 3 %); the account is credited amount − fee. */
    feeCents: cents("fee_cents").notNull(),
    /** A selected fixed-return offer; null means this is a standard pool deposit. */
    promoOfferId: uuid("promo_offer_id").references(() => promoOffers.id),
    /** Terms copied at booking so later offer edits cannot change an investor's agreement. */
    promoName: varchar("promo_name", { length: 100 }),
    promoTermMonths: integer("promo_term_months"),
    promoTotalReturnBps: integer("promo_total_return_bps"),
    reference: varchar("reference", { length: 32 }).notNull().unique(),
    status: depositStatusEnum("status").notNull().default("pending"),
    /** Day the payment arrived, entered when reconciling. Returns accrue from 7 days after it. */
    receivedOn: date("received_on", { mode: "string" }),
    /** When amount and fee were booked to the ledger: on reconciliation (before 2026-11-23: on submission). */
    creditedAt: timestamp("credited_at", { withTimezone: true }),
    /** Generated per form render; prevents double bookings from repeated submits. */
    idempotencyKey: uuid("idempotency_key").notNull(),
    createdAt: createdAt(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
    reviewNote: varchar("review_note", { length: 500 }),
  },
  (table) => [
    check("deposits_amount_positive", sql`${table.amountCents} > 0`),
    check("deposits_fee_range", sql`${table.feeCents} >= 0 and ${table.feeCents} < ${table.amountCents}`),
    check("deposits_promo_terms_snapshot", sql`(${table.promoOfferId} is null and ${table.promoName} is null and ${table.promoTermMonths} is null and ${table.promoTotalReturnBps} is null) or (${table.promoOfferId} is not null and ${table.promoName} is not null and ${table.promoTermMonths} is not null and ${table.promoTermMonths} between 1 and 120 and ${table.promoTotalReturnBps} is not null and ${table.promoTotalReturnBps} between 1 and 10000)`),
    check(
      "deposits_received_when_reconciled",
      sql`(${table.status} = 'reconciled') = (${table.receivedOn} is not null)`,
    ),
    check("deposits_credited_when_reconciled", sql`${table.status} <> 'reconciled' or ${table.creditedAt} is not null`),
    uniqueIndex("deposits_account_idempotency_idx").on(table.accountId, table.idempotencyKey),
    index("deposits_account_created_idx").on(table.accountId, table.createdAt),
    index("deposits_status_created_idx").on(table.status, table.createdAt),
    /** The activity log names its entity by id as text; live updates look the deposit up by it. */
    index("deposits_id_text_idx").on(sql`(${table.id}::text)`),
    index("deposits_promo_offer_id_idx").on(table.promoOfferId),
    index("deposits_savings_plan_idx").on(table.savingsPlanId, table.receivedOn),
  ],
);

export const withdrawals = pgTable(
  "withdrawals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    /** Amount paid out to the investor, in full. */
    amountCents: cents("amount_cents").notNull(),
    method: paymentMethodEnum("method").notNull(),
    asset: varchar("asset", { length: 24 }),
    /** Added on top of the payout (bank 2 %, exchange 3 %, grossed up); the account is debited amount + fee. */
    feeCents: cents("fee_cents").notNull(),
    reference: varchar("reference", { length: 32 }).notNull().unique(),
    /** Payout destination: an IBAN for bank transfers, a wallet address for crypto and exchange payouts. */
    iban: varchar("iban", { length: 34 }),
    accountHolder: varchar("account_holder", { length: 120 }),
    walletAddress: varchar("wallet_address", { length: 128 }),
    /** International bank account without an IBAN: account number with BIC and bank name. */
    accountNumber: varchar("account_number", { length: 34 }),
    bic: varchar("bic", { length: 11 }),
    bankName: varchar("bank_name", { length: 120 }),
    /** The bank holder's address, which the bank for payouts up to 800 € needs (owner, 23.12.2026). Bank payouts only. */
    holderStreet: varchar("holder_street", { length: 120 }),
    /** Postal code and city of the holder, e.g. "10115 Berlin". */
    holderCity: varchar("holder_city", { length: 120 }),
    /** Memo, tag or destination tag some networks and exchanges need besides the address. */
    memo: varchar("memo", { length: 64 }),
    status: withdrawalStatusEnum("status").notNull().default("pending"),
    /** Paid out by hand before or outside the platform and recorded by the admin afterwards; has no stored destination. */
    paidOutside: boolean("paid_outside").notNull().default(false),
    /** When payout and fee were booked to the ledger: on approval (before 2026-11-23: on request). */
    debitedAt: timestamp("debited_at", { withTimezone: true }),
    idempotencyKey: uuid("idempotency_key").notNull(),
    createdAt: createdAt(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
    reviewNote: varchar("review_note", { length: 500 }),
  },
  (table) => [
    check("withdrawals_amount_positive", sql`${table.amountCents} > 0`),
    check("withdrawals_debited_when_approved", sql`${table.status} <> 'approved' or ${table.debitedAt} is not null`),
    check("withdrawals_fee_non_negative", sql`${table.feeCents} >= 0`),
    check(
      "withdrawals_single_destination",
      sql`(${table.paidOutside} and num_nonnulls(${table.iban}, ${table.accountNumber}, ${table.walletAddress}, ${table.memo}) = 0)
        or (num_nonnulls(${table.iban}, ${table.accountNumber}, ${table.walletAddress}) = 1 and (${table.method} = 'bank_transfer') = (${table.walletAddress} is null) and (${table.accountNumber} is null or (${table.bic} is not null and ${table.bankName} is not null)) and (${table.memo} is null or ${table.walletAddress} is not null))`,
    ),
    uniqueIndex("withdrawals_account_idempotency_idx").on(table.accountId, table.idempotencyKey),
    index("withdrawals_account_created_idx").on(table.accountId, table.createdAt),
    index("withdrawals_status_created_idx").on(table.status, table.createdAt),
    /** The activity log names its entity by id as text; live updates look the withdrawal up by it. */
    index("withdrawals_id_text_idx").on(sql`(${table.id}::text)`),
  ],
);

/**
 * One row per booked month. The admin enters the pool's result for the previous month and
 * every account receives it on its day-weighted capital. Append-only, like the ledger.
 */
export const returnPeriods = pgTable(
  "return_periods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** First day of the booked month, e.g. 2026-10-01 for October 2026. */
    periodStart: date("period_start", { mode: "string" }).notNull().unique(),
    /** Monthly result in parts per million of the capital (2,35 % = 23 500); negative for a loss. */
    ratePpm: integer("rate_ppm").notNull(),
    /** Sum of all return entries booked for the month. */
    totalCents: cents("total_cents").notNull(),
    accountCount: integer("account_count").notNull(),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [
    check("return_periods_rate_range", sql`${table.ratePpm} > -1000000 and ${table.ratePpm} <= 1000000`),
    check("return_periods_first_of_month", sql`extract(day from ${table.periodStart}) = 1`),
    /** The activity log names its entity by id as text; live updates look the booked month up by it. */
    index("return_periods_id_text_idx").on(sql`(${table.id}::text)`),
  ],
);

/** Direct referral assignment; IDs stay stable when an investor changes their public code. */
/**
 * Who earns the Partner-Provision (PV) on an investor's returns. Usually the partner who brought them in; it can be the
 * investor themself, who then earns the PV on their own investment ("rewards for the Own Invest" in the owner's list).
 */
export const referrals = pgTable("referrals", {
  clientAccountId: uuid("client_account_id").primaryKey().references(() => accounts.id),
  partnerAccountId: uuid("partner_account_id").notNull().references(() => accounts.id),
  /**
   * A fixed commission per monthly return instead of 15 % of it, e.g. "+170 Euro fix Own-Provision" in the owner's list.
   * Paid only on a positive return; Fixed Income commission keeps the usual rule.
   */
  fixedCommissionCents: cents("fixed_commission_cents"),
}, (table) => [check("referrals_fixed_commission_positive", sql`${table.fixedCommissionCents} is null or ${table.fixedCommissionCents} > 0`)]);

// Only the latest unconfirmed review for each sender is retained.
export const transferReviews = pgTable("transfer_reviews", {
  senderUserId: uuid("sender_user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  reviewId: uuid("review_id").notNull(),
  recipientAccountId: uuid("recipient_account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  recipientCode: varchar("recipient_code", { length: 20 }).notNull(),
  maskedName: text("masked_name").notNull(),
  amountCents: cents("amount_cents").notNull(),
  remainingCents: cents("remaining_cents").notNull(),
  canEmailBoth: boolean("can_email_both").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const transfers = pgTable("client_transfers", {
  id: uuid("id").primaryKey().defaultRandom(),
  senderId: uuid("sender_id").notNull().references(() => accounts.id),
  recipientId: uuid("recipient_id").notNull().references(() => accounts.id),
  amountCents: cents("amount_cents").notNull(),
  reference: varchar("reference", { length: 32 }).notNull().unique(),
  idempotencyKey: uuid("idempotency_key").notNull(),
  createdAt: createdAt(),
}, (table) => [
  uniqueIndex("transfer_retry").on(table.senderId, table.idempotencyKey),
  check("transfer_valid", sql`${table.senderId} <> ${table.recipientId} and ${table.amountCents} > 0`),
]);

/**
 * Monthly payout instructions. "rewards" stands alone; "fixed" may be split, one row per payout account (e.g. 990 €
 * to each of three bank accounts, as bank payouts are limited per account and month).
 */
export const payoutPlans = pgTable("payout_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  mode: varchar("mode", {length: 12}).$type<"fixed" | "rewards">().notNull(),
  amountCents: cents("amount_cents"),
  method: paymentMethodEnum("method").notNull(),
  asset: varchar("asset", { length: 24 }),
  iban: varchar("iban", { length: 34 }),
  accountHolder: varchar("account_holder", { length: 120 }),
  walletAddress: varchar("wallet_address", { length: 128 }),
  /** International bank account without an IBAN: account number with BIC and bank name. */
  accountNumber: varchar("account_number", { length: 34 }),
  bic: varchar("bic", { length: 11 }),
  bankName: varchar("bank_name", { length: 120 }),
  /** The bank holder's address, which the bank for payouts up to 800 € needs (owner, 23.12.2026). Bank payouts only. */
  holderStreet: varchar("holder_street", { length: 120 }),
  /** Postal code and city of the holder, e.g. "10115 Berlin". */
  holderCity: varchar("holder_city", { length: 120 }),
  /** Memo, tag or destination tag some networks and exchanges need besides the address. */
  memo: varchar("memo", { length: 64 }),
  startsOn: date("starts_on", { mode: "string" }).notNull(),
}, (table) => [
  index("payout_plans_account_idx").on(table.accountId),
  check("plan_amount", sql`(${table.mode} = 'fixed' and ${table.amountCents} is not null and ${table.amountCents} >= 10000 and ${table.amountCents} % 100 = 0) or (${table.mode} = 'rewards' and ${table.amountCents} is null)`),
  check("plan_destination", sql`num_nonnulls(${table.iban}, ${table.accountNumber}, ${table.walletAddress}) = 1 and (${table.method} = 'bank_transfer') = (${table.walletAddress} is null) and (${table.accountNumber} is null or (${table.bic} is not null and ${table.bankName} is not null)) and (${table.memo} is null or ${table.walletAddress} is not null)`),
]);

/**
 * Payout accounts an investor saved on their profile (at most 3 SEPA accounts and 5 wallet or exchange addresses,
 * enforced by the service). Withdrawals and monthly instructions may only use these; each request still stores its
 * own copy of the destination, so removing a method never changes history. The account holder is required for new
 * SEPA entries; entries carried over from earlier payouts may lack it.
 */
export const paymentMethods = pgTable("payment_methods", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  method: paymentMethodEnum("method").notNull(),
  asset: varchar("asset", { length: 24 }),
  iban: varchar("iban", { length: 34 }),
  accountHolder: varchar("account_holder", { length: 120 }),
  walletAddress: varchar("wallet_address", { length: 128 }),
  /** International bank account without an IBAN: account number with BIC and bank name. */
  accountNumber: varchar("account_number", { length: 34 }),
  bic: varchar("bic", { length: 11 }),
  bankName: varchar("bank_name", { length: 120 }),
  /** The bank holder's address, which the bank for payouts up to 800 € needs (owner, 23.12.2026). Bank payouts only. */
  holderStreet: varchar("holder_street", { length: 120 }),
  /** Postal code and city of the holder, e.g. "10115 Berlin". */
  holderCity: varchar("holder_city", { length: 120 }),
  /** Memo, tag or destination tag some networks and exchanges need besides the address. */
  memo: varchar("memo", { length: 64 }),
  createdAt: createdAt(),
}, (table) => [
  check(
    "payment_methods_destination",
    sql`num_nonnulls(${table.iban}, ${table.accountNumber}, ${table.walletAddress}) = 1 and (${table.method} = 'bank_transfer') = (${table.walletAddress} is null) and (${table.accountNumber} is null or (${table.bic} is not null and ${table.bankName} is not null)) and (${table.memo} is null or ${table.walletAddress} is not null) and (${table.method} = 'bank_transfer') = (${table.asset} is null)`,
  ),
  uniqueIndex("payment_methods_account_iban_idx").on(table.accountId, table.iban),
  uniqueIndex("payment_methods_account_number_idx").on(table.accountId, table.accountNumber, table.bic),
  uniqueIndex("payment_methods_account_wallet_idx").on(table.accountId, table.method, table.asset, table.walletAddress),
]);

/**
 * Append-only ledger: every money movement is one immutable row holding the signed
 * amount and the resulting balance. UPDATE/DELETE are blocked by a database trigger
 * (see the `append_only_tables` migration); corrections are new reversal entries.
 */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    entryType: ledgerEntryTypeEnum("entry_type").notNull(),
    /** Signed amount: credits are positive, debits negative. */
    amountCents: cents("amount_cents").notNull(),
    balanceAfterCents: cents("balance_after_cents").notNull(),
    depositId: uuid("deposit_id").references(() => deposits.id),
    withdrawalId: uuid("withdrawal_id").references(() => withdrawals.id),
    returnPeriodId: uuid("return_period_id").references(() => returnPeriods.id),
    promoBookingId: uuid("promo_booking_id").references(() => promoBookings.id),
    transferId: uuid("transfer_id").references(() => transfers.id),
    rewardEntryId: bigint("reward_entry_id", { mode: "number" }).references((): AnyPgColumn => ledgerEntries.id),
    openingBalanceId: uuid("opening_balance_id").references(() => openingBalances.id),
    fixPoolMaturityId: uuid("fix_pool_maturity_id").references(() => fixPoolMaturities.id),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [
    check("ledger_entries_amount_non_zero", sql`${table.amountCents} <> 0`),
    check("ledger_entries_balance_non_negative", sql`${table.balanceAfterCents} >= 0`),
    check(
      "ledger_entries_single_source",
      // A commission correction has no source row; every other entry has exactly one. (Text compare: see migration 0045.)
      sql`num_nonnulls(${table.depositId}, ${table.withdrawalId}, ${table.returnPeriodId}, ${table.promoBookingId}, ${table.transferId}, ${table.rewardEntryId}, ${table.openingBalanceId}, ${table.fixPoolMaturityId}) = case when ${table.entryType}::text = 'commission_correction' then 0 else 1 end`,
    ),
    uniqueIndex("ledger_commission_once").on(table.rewardEntryId),
    /** A Fix-Pool maturity is credited exactly once. */
    uniqueIndex("ledger_fix_pool_maturity_once").on(table.fixPoolMaturityId).where(sql`${table.fixPoolMaturityId} is not null`),
    // An opening balance is booked once per account (`opening_balances` is unique per account). Corrections of it are
    // further lines on it, in either direction (a missed 2 % bank fee, the owner's November method), so they count from
    // its balance date.
    index("ledger_entries_opening_balance_idx").on(table.openingBalanceId),
    uniqueIndex("ledger_transfer_once").on(table.transferId, table.entryType),
    index("ledger_entries_account_created_idx").on(table.accountId, table.createdAt, table.id),
    /** Each account receives at most one return per booked month. */
    uniqueIndex("ledger_entries_account_return_period_idx")
      .on(table.accountId, table.returnPeriodId)
      .where(sql`${table.returnPeriodId} is not null`),
    /** Exactly one maturity return can be posted for a promotional deposit. */
    uniqueIndex("ledger_entries_promo_return_deposit_idx")
      .on(table.depositId)
      .where(sql`${table.entryType} = 'promo_return'`),
    uniqueIndex("ledger_entries_promo_booking_type_idx")
      .on(table.promoBookingId, table.entryType)
      .where(sql`${table.promoBookingId} is not null`),
    /** A booked month's entries, e.g. for its live update; the index above leads with the account. */
    index("ledger_entries_return_period_idx")
      .on(table.returnPeriodId)
      .where(sql`${table.returnPeriodId} is not null`),
    index("ledger_entries_created_idx").on(table.createdAt),
  ],
);

/**
 * Which partner-commission lines a commission correction cancels or moves, with the signed share of each, so the
 * commission per client and month stays traceable (the correction itself has no source row). A moved line has two
 * parts: minus on the partner who wrongly had it, plus on the right one. Parts add up to the correction. Append-only.
 */
export const commissionCorrectionParts = pgTable("commission_correction_parts", {
  correctionEntryId: bigint("correction_entry_id", { mode: "number" }).notNull().references(() => ledgerEntries.id),
  correctedEntryId: bigint("corrected_entry_id", { mode: "number" }).notNull().references(() => ledgerEntries.id),
  amountCents: cents("amount_cents").notNull(),
}, (table) => [
  primaryKey({ columns: [table.correctionEntryId, table.correctedEntryId] }),
  check("commission_correction_parts_amount_non_zero", sql`${table.amountCents} <> 0`),
]);

// ---------------------------------------------------------------------------
// Activity logging (append-only, protected by the same trigger as the ledger)
// ---------------------------------------------------------------------------

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    action: varchar("action", { length: 64 }).$type<AuditAction>().notNull(),
    entityType: varchar("entity_type", { length: 32 }),
    entityId: varchar("entity_id", { length: 64 }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: createdAt(),
  },
  (table) => [index("audit_logs_created_idx").on(table.createdAt), index("audit_logs_actor_idx").on(table.actorUserId)],
);

// ---------------------------------------------------------------------------
// Public website
// ---------------------------------------------------------------------------

export const legalPages = pgTable("legal_pages", {
  page: text("page", { enum: LEGAL_PAGE_KEYS }).primaryKey(),
  bodyDe: text("body_de").notNull().default(""),
  bodyEn: text("body_en").notNull().default(""),
  visible: boolean("visible").notNull().default(false),
  revision: integer("revision").notNull().default(0),
}, (table) => [
  check("legal_pages_supported", sql`${table.page} in ('imprint', 'privacy')`),
  check("legal_pages_published_content", sql`not ${table.visible} or btrim(${table.bodyDe}) <> '' or btrim(${table.bodyEn}) <> ''`),
]);

export type LegalPageSettings = typeof legalPages.$inferSelect;

/** Notices on the public News page, written by the admin. Not money data, so they can be edited and deleted. */
export const newsEntries = pgTable(
  "news_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The date shown with the notice; the website lists notices newest first. */
    publishedOn: date("published_on", { mode: "string" }).notNull(),
    textDe: text("text_de").notNull(),
    /** Optional; the English website shows the German text when it is missing. */
    textEn: text("text_en"),
    /** Hidden notices stay in the admin list but are not shown on the website. */
    visible: boolean("visible").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Same date: the notice added later comes first.
    index("news_entries_published_idx").on(table.publishedOn.desc(), table.createdAt.desc()),
    check("news_entries_text_de_length", sql`char_length(${table.textDe}) between 1 and 500`),
    check(
      "news_entries_text_en_length",
      sql`${table.textEn} IS NULL OR char_length(${table.textEn}) between 1 and 500`,
    ),
  ],
);


// ---------------------------------------------------------------------------
// Pool settings
// ---------------------------------------------------------------------------

/** One row (id 1, created by its migration) with what the admin sets on the pool page; see `src/lib/pool-settings.ts`. */
export const poolSettings = pgTable(
  "pool_settings",
  {
    id: integer("id").primaryKey().default(1),
    depositsOpen: boolean("deposits_open").notNull().default(true),
    depositsFrom: date("deposits_from", { mode: "string" }),
    depositsUntil: date("deposits_until", { mode: "string" }),
    depositMinCents: cents("deposit_min_cents").notNull(),
    depositMaxCents: cents("deposit_max_cents").notNull(),
    withdrawalMinCents: cents("withdrawal_min_cents").notNull(),
    withdrawalMaxCents: cents("withdrawal_max_cents").notNull(),
    /** Days after an investor's latest deposit before they can book a Fix-Pool (Festzinsanlage); 0 = no wait. */
    fixPoolWaitDays: integer("fix_pool_wait_days").notNull().default(5),
    noticeDe: text("notice_de"),
    noticeEn: text("notice_en"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("pool_settings_single_row", sql`${table.id} = 1`),
    check("pool_settings_fix_pool_wait_days", sql`${table.fixPoolWaitDays} between 0 and 60`),
    check("pool_settings_deposit_dates", sql`${table.depositsFrom} <= ${table.depositsUntil}`),
    check(
      "pool_settings_deposit_limits",
      sql`${table.depositMinCents} > 0 and ${table.depositMinCents} <= ${table.depositMaxCents}`,
    ),
    // Withdrawals can't be blocked through their limits.
    check(
      "pool_settings_withdrawal_limits",
      sql`${table.withdrawalMinCents} between 1 and 10000 and ${table.withdrawalMaxCents} >= 100000`,
    ),
    check(
      "pool_settings_notice_de_length",
      sql`${table.noticeDe} IS NULL OR char_length(${table.noticeDe}) between 1 and 500`,
    ),
    check(
      "pool_settings_notice_en_length",
      sql`${table.noticeEn} IS NULL OR char_length(${table.noticeEn}) between 1 and 500`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Inferred types
// ---------------------------------------------------------------------------

export type User = typeof users.$inferSelect;
export type UserRole = (typeof userRoleEnum.enumValues)[number];
/** Derived from `users.deactivated_at` (null = active). */
export type InvestorStatus = "active" | "deactivated";
export type Account = typeof accounts.$inferSelect;
export type Deposit = typeof deposits.$inferSelect;
export type SavingsPlan = typeof savingsPlans.$inferSelect;
export type DepositStatus = (typeof depositStatusEnum.enumValues)[number];
export type Withdrawal = typeof withdrawals.$inferSelect;
export type WithdrawalStatus = (typeof withdrawalStatusEnum.enumValues)[number];
export type ReturnPeriod = typeof returnPeriods.$inferSelect;
export type LedgerEntry = typeof ledgerEntries.$inferSelect;
export type LedgerEntryType = (typeof ledgerEntryTypeEnum.enumValues)[number];
export type NewsEntry = typeof newsEntries.$inferSelect;
export type PromoOffer = typeof promoOffers.$inferSelect;
export type PromoBooking = typeof promoBookings.$inferSelect;
export type PromoBookingStatus = (typeof promoBookingStatusEnum.enumValues)[number];
export type PoolSettingsRow = typeof poolSettings.$inferSelect;
