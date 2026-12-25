import { z } from "zod";
import { normalizePhone } from "./phone";
import { BIC_PATTERN } from "./deposit-accounts";
import type { Locale } from "@/i18n/config";
import { dictionaries } from "@/i18n/dictionaries";
import { isIsoMonth } from "@/lib/calendar";
import { DEPOSIT_COINS, PAYOUT_COINS } from "@/lib/payment-rails";
import { PAYMENT_METHODS } from "@/lib/fees";
import { getFormatter } from "@/lib/format";
import { isValidIban, normalizeIban } from "@/lib/iban";
import { INVESTOR_CODE_MAX_LENGTH, INVESTOR_CODE_MIN_LENGTH, INVESTOR_CODE_PATTERN } from "@/lib/investor-code";
import {
  MAX_TEMPLATE_BODY_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
  MAX_TEMPLATE_SUBJECT_LENGTH,
  normalizeTemplateText,
  templateProblems,
} from "@/lib/email-template";
import { MAX_NEWS_TEXT_LENGTH } from "@/lib/news";
import { MAX_PROMO_DETAILS_LENGTH } from "@/lib/promo";
import { MAX_TRANSACTION_CENTS, MIN_TRANSACTION_CENTS, parseAmountToCents, parsePercentToPpm } from "@/lib/money";
import {
  HIGHEST_WITHDRAWAL_MIN_CENTS,
  LOWEST_WITHDRAWAL_MAX_CENTS, MAX_FIX_POOL_WAIT_DAYS,
  MAX_POOL_NOTICE_LENGTH,
} from "@/lib/pool-settings";
import { MAX_RATE_PPM, MIN_RATE_PPM_EXCLUSIVE } from "@/lib/returns";

/** At most this many investor IDs are saved at once from the investor list (a page shows 20). */
export const MAX_INVESTOR_CODE_CHANGES = 50;

/** Wallet or exchange deposit addresses: 20–128 letters and digits, plus ":._-" for tags and URIs. */
const WALLET_ADDRESS_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._-]{19,127}$/;

/** Builds every form schema with error messages and number notation for one locale. */
function createSchemas(locale: Locale) {
  const text = dictionaries[locale].validation;
  const format = getFormatter(locale);

  // -------------------------------------------------------------------------
  // Building blocks
  // -------------------------------------------------------------------------

  const emailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .min(1, { error: text.required })
    .max(255, { error: text.invalidEmail })
    .pipe(z.email({ error: text.invalidEmail }));

  /** An email address, or nothing (an empty field is stored as null). */
  const optionalEmailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .max(255, { error: text.invalidEmail })
    .optional()
    .transform((value) => value || null)
    .pipe(z.email({ error: text.invalidEmail }).nullable());

  const newPasswordSchema = z
    .string()
    .min(10, { error: text.passwordTooShort })
    .max(128, { error: text.passwordTooLong });

  const phoneSchema = z.string().trim().min(1, { error: text.required }).max(32, { error: text.invalidPhone })
    .transform((value, context) => {
      const phone = normalizePhone(value);
      if (!phone) context.addIssue({ code: "custom", message: text.invalidPhone });
      return phone ?? "";
    });
  const optionalPhoneSchema = z.string().trim().max(32, { error: text.invalidPhone }).optional()
    .transform((value, context) => {
      if (!value) return null;
      const phone = normalizePhone(value);
      if (!phone) context.addIssue({ code: "custom", message: text.invalidPhone });
      return phone;
    });
  const fullNameSchema = z.string().trim().min(2, { error: text.nameTooShort }).max(120, { error: text.nameTooLong });

  /** Investor ID like 01GR01 or INV-0042; lower-case input is accepted and stored upper-case. */
  const investorCodeSchema = z
    .string()
    .trim()
    .toUpperCase()
    .min(1, { error: text.required })
    .min(INVESTOR_CODE_MIN_LENGTH, { error: text.investorCodeTooShort(INVESTOR_CODE_MIN_LENGTH) })
    .max(INVESTOR_CODE_MAX_LENGTH, { error: text.investorCodeTooLong(INVESTOR_CODE_MAX_LENGTH) })
    .regex(INVESTOR_CODE_PATTERN, { error: text.invalidInvestorCode });

  /** Sign-in accepts an email address (contains "@") or an investor ID, each normalised like its own field. */
  const loginIdentifierSchema = z
    .string()
    .trim()
    .min(1, { error: text.required })
    .max(255, { error: text.invalidLogin })
    .transform((value, context): { email: string } | { investorCode: string } => {
      if (value.includes("@")) {
        const email = value.toLowerCase();
        if (z.email().safeParse(email).success) return { email };
      } else {
        const investorCode = value.toUpperCase();
        if (INVESTOR_CODE_PATTERN.test(investorCode)) return { investorCode };
      }
      context.addIssue({ code: "custom", message: text.invalidLogin });
      return z.NEVER;
    });

  /** Treat a blank ID field as omitted. */
  const optionalInvestorCodeSchema = z
    .string()
    .trim()
    .transform((code) => code || undefined)
    .pipe(investorCodeSchema.optional());

  /** Accepts the locale's notation ("1.234,56" in German, "1,234.56" in English) and yields integer cents. */
  const amountSchema = z.string().transform((value, context) => {
    const amountCents = parseAmountToCents(value, locale);
    if (amountCents === null) {
      context.addIssue({ code: "custom", message: text.invalidAmount });
      return z.NEVER;
    }
    if (amountCents < MIN_TRANSACTION_CENTS) {
      context.addIssue({ code: "custom", message: text.amountTooSmall(format.currency(MIN_TRANSACTION_CENTS)) });
      return z.NEVER;
    }
    if (amountCents > MAX_TRANSACTION_CENTS) {
      context.addIssue({ code: "custom", message: text.amountTooLarge(format.currency(MAX_TRANSACTION_CENTS)) });
      return z.NEVER;
    }
    return amountCents;
  });

  const wholeEuroAmountSchema = amountSchema.refine((value) => value % 100 === 0, { error: text.promoWholeEuros });

  /** Promo percentages are kept to two decimals as integer basis points (2.00% -> 200). */
  const promoReturnSchema = z.string().transform((value, context) => {
    const basisPoints = parseAmountToCents(value, locale);
    if (basisPoints === null || basisPoints <= 0) {
      context.addIssue({ code: "custom", message: text.invalidRate });
      return z.NEVER;
    }
    if (basisPoints > 10_000) {
      context.addIssue({ code: "custom", message: text.promoReturnTooLarge });
      return z.NEVER;
    }
    return basisPoints;
  });

  const idempotencyKeySchema = z.uuid({ error: text.invalidRequest });

  const paymentMethodSchema = z.enum(PAYMENT_METHODS, { error: text.invalidPaymentMethod });

  const ibanSchema = z.string().transform(normalizeIban).refine(isValidIban, { error: text.invalidIban });

  const walletAddressSchema = z.string().trim().regex(WALLET_ADDRESS_PATTERN, { error: text.invalidWalletAddress });

  /** International account number without an IBAN: 4–34 letters and digits; spaces and dashes are removed. */
  const accountNumberSchema = z.string().transform((value) => value.replace(/[\s-]+/g, "").toUpperCase())
    .refine((value) => /^[A-Z0-9]{4,34}$/.test(value), { error: text.invalidAccountNumber });
  const bicSchema = z.string().trim().toUpperCase().refine((value) => BIC_PATTERN.test(value), { error: text.invalidBic });

  /**
   * A bank payout account: an IBAN (SEPA; BIC optional) or an international account number with BIC and bank name.
   * Without either, the IBAN is reported as missing.
   */
  function bankAccount<T extends { accountHolder?: string; iban?: string; accountNumber?: string; bic?: string; bankName?: string }>(value: T, context: z.RefinementCtx) {
    const { accountHolder: holderInput, iban, accountNumber, bic, bankName, ...rest } = value;
    const name = (bankName ?? "").trim();
    const destination = bankDestination(iban, accountNumber, bic, name, context);
    // Checked after the account, so a form with both missing reports both, the account first.
    const accountHolder = (holderInput ?? "").trim();
    if (!accountHolder || accountHolder.length > 120) {
      context.addIssue({ code: "custom", path: ["accountHolder"], message: accountHolder ? text.nameTooLong : text.required });
    }
    if (!destination || !accountHolder || accountHolder.length > 120) return z.NEVER;
    return { ...rest, accountHolder, ...destination };
  }

  /** The holder's address for bank payouts: street with house number, and postal code with city (owner, 23.12.2026). */
  const holderStreetSchema = z.string().trim().max(120, { error: text.addressTooLong })
    .refine((value) => value.length >= 3 && /\p{L}/u.test(value) && /\d/.test(value), { error: text.streetInvalid });
  const holderCitySchema = z.string().trim().max(120, { error: text.addressTooLong })
    .refine((value) => value.length >= 3 && /\p{L}/u.test(value), { error: text.cityInvalid });
  const holderAddressFields = { holderStreet: z.string().optional(), holderCity: z.string().optional() };

  /** Checks and trims the address; both lines are required. */
  function holderAddress<T extends { holderStreet?: string | null; holderCity?: string | null }>(value: T, context: z.RefinementCtx) {
    const street = holderStreetSchema.safeParse(value.holderStreet ?? "");
    const city = holderCitySchema.safeParse(value.holderCity ?? "");
    if (!street.success) context.addIssue({ code: "custom", path: ["holderStreet"], message: street.error.issues[0].message });
    if (!city.success) context.addIssue({ code: "custom", path: ["holderCity"], message: city.error.issues[0].message });
    if (!street.success || !city.success) return z.NEVER;
    return { ...value, holderStreet: street.data, holderCity: city.data };
  }

  function bankDestination(iban: string | undefined, accountNumber: string | undefined, bic: string | undefined, name: string, context: z.RefinementCtx) {
    if (iban?.trim()) {
      const parsedIban = ibanSchema.safeParse(iban);
      const parsedBic = bic?.trim() ? bicSchema.safeParse(bic) : null;
      if (!parsedIban.success) context.addIssue({ code: "custom", path: ["iban"], message: text.invalidIban });
      if (parsedBic && !parsedBic.success) context.addIssue({ code: "custom", path: ["bic"], message: text.invalidBic });
      if (name.length > 120) context.addIssue({ code: "custom", path: ["bankName"], message: text.nameTooLong });
      if (!parsedIban.success || (parsedBic && !parsedBic.success) || name.length > 120) return null;
      return { iban: parsedIban.data, accountNumber: null, bic: parsedBic?.data ?? null, bankName: name || null };
    }
    if (accountNumber?.trim()) {
      const parsedNumber = accountNumberSchema.safeParse(accountNumber);
      const parsedBic = bicSchema.safeParse(bic ?? "");
      if (!parsedNumber.success) context.addIssue({ code: "custom", path: ["accountNumber"], message: text.invalidAccountNumber });
      if (!parsedBic.success) context.addIssue({ code: "custom", path: ["bic"], message: text.invalidBic });
      if (!name || name.length > 120) context.addIssue({ code: "custom", path: ["bankName"], message: name ? text.nameTooLong : text.required });
      if (!parsedNumber.success || !parsedBic.success || !name || name.length > 120) return null;
      return { iban: null, accountNumber: parsedNumber.data, bic: parsedBic.data, bankName: name };
    }
    context.addIssue({ code: "custom", path: ["iban"], message: text.invalidIban });
    return null;
  }

  /** A full name: at least a first and a last name, at most 120 characters. */
  function isFullName(name: string): boolean {
    return name.length <= 120 && name.split(/\s+/).filter(part => part.length > 0).length >= 2;
  }

  /** A saved payout method needs the holder's full name, for a bank account and a wallet alike (owner's rule, 18.12.2026). */
  function requireFullHolder<T extends { accountHolder?: string | null }>(value: T, context: z.RefinementCtx) {
    const holder = (value.accountHolder ?? "").trim();
    if (holder && !isFullName(holder)) {
      context.addIssue({ code: "custom", path: ["accountHolder"], message: holder.length > 120 ? text.nameTooLong : text.fullNameRequired });
      return z.NEVER;
    }
    return value;
  }

  /** A wallet or exchange payout: the holder's name and the optional memo or tag. */
  function walletAccount<T extends { accountHolder?: string; memo?: string }>(value: T, context: z.RefinementCtx) {
    const accountHolder = (value.accountHolder ?? "").trim();
    if (!accountHolder || accountHolder.length > 120) {
      context.addIssue({ code: "custom", path: ["accountHolder"], message: accountHolder ? text.nameTooLong : text.required });
    }
    const withMemo = walletMemo(value, context);
    if (!accountHolder || accountHolder.length > 120) return z.NEVER;
    return { ...withMemo, accountHolder };
  }

  /** The optional memo or tag of a wallet or exchange payout. */
  function walletMemo<T extends { memo?: string }>(value: T, context: z.RefinementCtx) {
    const memo = (value.memo ?? "").trim();
    if (memo.length > 64) {
      context.addIssue({ code: "custom", path: ["memo"], message: text.memoTooLong });
      return z.NEVER;
    }
    return { ...value, memo: memo || null };
  }

  const bankFields = {
    accountHolder: z.string().optional(), iban: z.string().optional(), accountNumber: z.string().optional(), bic: z.string().optional(), bankName: z.string().optional(),
  };

  /** Monthly result in percent ("2,35", "-0,8") as parts per million, above −100 % and at most +100 %. */
  const rateSchema = z.string().transform((value, context) => {
    const ratePpm = parsePercentToPpm(value);
    if (ratePpm === null) {
      context.addIssue({ code: "custom", message: text.invalidRate });
      return z.NEVER;
    }
    if (ratePpm <= MIN_RATE_PPM_EXCLUSIVE || ratePpm > MAX_RATE_PPM) {
      context.addIssue({ code: "custom", message: text.rateOutOfRange });
      return z.NEVER;
    }
    return ratePpm;
  });

  const monthSchema = z.string().refine(isIsoMonth, { error: text.invalidMonth });

  const optionalNoteSchema = z
    .string()
    .trim()
    .max(500, { error: text.noteTooLong })
    .transform((note) => note || undefined);

  const optionalNoticeSchema = z
    .string()
    .trim()
    .max(MAX_POOL_NOTICE_LENGTH, { error: text.newsTextTooLong(MAX_POOL_NOTICE_LENGTH) })
    .transform((notice) => notice || null);

  // -------------------------------------------------------------------------
  // Form schemas
  // -------------------------------------------------------------------------

  const investorCredentials = z.object({
    fullName: fullNameSchema, email: emailSchema, password: newPasswordSchema, passwordConfirmation: z.string(),
  });
  const passwordsMatch = (values: { password: string; passwordConfirmation: string }) =>
    values.password === values.passwordConfirmation;
  const confirmationError = { error: text.passwordMismatch, path: ["passwordConfirmation"] };

  return {
    forgotPasswordSchema: z.object({ login: loginIdentifierSchema }),
    resetPasswordSchema: z
      .object({ newPassword: newPasswordSchema, newPasswordConfirmation: z.string() })
      .refine((values) => values.newPassword === values.newPasswordConfirmation, {
        error: text.passwordMismatch,
        path: ["newPasswordConfirmation"],
      }),

    loginSchema: z.object({
      login: loginIdentifierSchema,
      password: z.string().min(1, { error: text.required }).max(128, { error: text.passwordTooLong }),
    }),

    createInvestorSchema: investorCredentials.extend({
      investorCode: optionalInvestorCodeSchema,
      referralCode: optionalInvestorCodeSchema.optional(),
    }).refine(passwordsMatch, confirmationError),
    registerSchema: investorCredentials.extend({ phone: phoneSchema, referralCode: optionalInvestorCodeSchema.optional() }).refine(passwordsMatch, confirmationError),

    changePasswordSchema: z
      .object({
        currentPassword: z.string().min(1, { error: text.required }).max(128, { error: text.passwordTooLong }),
        newPassword: newPasswordSchema,
        newPasswordConfirmation: z.string(),
      })
      .refine((values) => values.newPassword === values.newPasswordConfirmation, {
        error: text.passwordMismatch,
        path: ["newPasswordConfirmation"],
      })
      .refine((values) => values.newPassword !== values.currentPassword, {
        error: text.passwordUnchanged,
        path: ["newPassword"],
      }),

    /**
     * The own email is the login name and belongs to one account only. An address another account already has (a spouse,
     * a partner) goes into `sharedEmail` instead: emails go there and the investor signs in with the ID. One of the two, or none.
     */
    adminUpdateInvestorSchema: z
      .object({
        userId: z.uuid({ error: text.invalidRequest }),
        fullName: fullNameSchema,
        email: optionalEmailSchema,
        sharedEmail: optionalEmailSchema,
        phone: optionalPhoneSchema,
        investorCode: investorCodeSchema,
      })
      .superRefine((values, context) => {
        if (values.email && values.sharedEmail) {
          context.addIssue({ code: "custom", path: ["sharedEmail"], message: text.sharedEmailWithOwn });
        }
      }),

    /** Investor IDs edited in the investor list, saved together; the same new ID twice is marked on both rows. */
    adminInvestorCodesSchema: z
      .array(z.object({ userId: z.uuid({ error: text.invalidRequest }), investorCode: investorCodeSchema }))
      .min(1, { error: text.invalidRequest })
      .max(MAX_INVESTOR_CODE_CHANGES, { error: text.invalidRequest })
      .superRefine((changes, context) => {
        const codeCounts = new Map<string, number>();
        for (const { investorCode } of changes) {
          codeCounts.set(investorCode, (codeCounts.get(investorCode) ?? 0) + 1);
        }
        changes.forEach(({ investorCode }, index) => {
          if (codeCounts.get(investorCode)! > 1) {
            context.addIssue({ code: "custom", message: text.investorCodeTwice, path: [index, "investorCode"] });
          }
        });
      }),

    adminSetPasswordSchema: z
      .object({
        userId: z.uuid({ error: text.invalidRequest }),
        newPassword: newPasswordSchema,
        newPasswordConfirmation: z.string(),
      })
      .refine((values) => values.newPassword === values.newPasswordConfirmation, {
        error: text.passwordMismatch,
        path: ["newPasswordConfirmation"],
      }),

    /** Deactivating or activating an investor (`status` is the new status), with an optional note for the log. */
    adminInvestorStatusSchema: z.object({
      userId: z.uuid({ error: text.invalidRequest }),
      status: z.enum(["active", "deactivated"], { error: text.invalidRequest }),
      note: optionalNoteSchema,
    }),

    /** A notice for the public News page, written in German; DeepL translates it to English when it is saved. */
    newsEntrySchema: z.object({
      publishedOn: z.iso.date({ error: text.invalidDate }),
      textDe: z
        .string()
        .trim()
        .min(1, { error: text.required })
        .max(MAX_NEWS_TEXT_LENGTH, { error: text.newsTextTooLong(MAX_NEWS_TEXT_LENGTH) }),
      visible: z.boolean(),
    }),

    newsIdSchema: z.uuid({ error: text.invalidRequest }),

    // The text is kept as typed (spaces and blank lines matter in an email); only the line ends are unified.
    emailTemplateSchema: z
      .object({
        name: z.string().trim().min(1, { error: text.required }).max(MAX_TEMPLATE_NAME_LENGTH, { error: text.newsTextTooLong(MAX_TEMPLATE_NAME_LENGTH) }),
        subject: z.string().trim().min(1, { error: text.required }).max(MAX_TEMPLATE_SUBJECT_LENGTH, { error: text.newsTextTooLong(MAX_TEMPLATE_SUBJECT_LENGTH) }),
        body: z
          .string()
          .transform(normalizeTemplateText)
          .refine((body) => body.trim().length > 0, { error: text.required })
          .refine((body) => body.length <= MAX_TEMPLATE_BODY_LENGTH, { error: text.newsTextTooLong(MAX_TEMPLATE_BODY_LENGTH) }),
      })
      .superRefine(({ subject, body }, context) => {
        for (const problem of templateProblems(subject, body)) {
          const message = problem.kind === "missing"
            ? text.templatePlaceholdersMissing(problem.placeholders)
            : text.templatePlaceholderUnknown(problem.token);
          context.addIssue({ code: "custom", path: [problem.kind === "unknown" && subject.includes(problem.token) ? "subject" : "body"], message });
        }
      }),

    emailTemplateIdSchema: z.uuid({ error: text.invalidRequest }),

    promoIdSchema: z.uuid({ error: text.invalidRequest }),
    promoBookingSchema: z.object({
      promoId: z.uuid({ error: text.invalidRequest }),
      amount: wholeEuroAmountSchema,
      idempotencyKey: idempotencyKeySchema,
      start: z.enum(["processing", "date"]).default("processing"),
      startOn: z.iso.date({ error: text.invalidDate }).or(z.literal("")).default(""),
    }).refine(({ start, startOn }) => start === "processing" || startOn !== "", { error: text.invalidDate, path: ["startOn"] })
      .transform(({ promoId, amount, idempotencyKey, start, startOn }) => ({ promoId, amountCents: amount, idempotencyKey, startOn: start === "date" ? startOn : null })),

    promoOfferSchema: z
      .object({
        name: z.string().trim().min(1, { error: text.required }).max(100, { error: text.promoNameTooLong(100) }),
        bookingFrom: z.iso.date({ error: text.invalidDate }).or(z.literal("")).optional().transform(value => value || null),
        bookingUntil: z.iso.date({ error: text.invalidDate }).or(z.literal("")).transform(value => value || null),
        minDeposit: wholeEuroAmountSchema,
        maxDeposit: wholeEuroAmountSchema,
        termMonths: z.string().regex(/^\d+$/, { error: text.invalidRequest }).transform(Number).pipe(z.number().int().min(1, { error: text.invalidRequest }).max(120, { error: text.invalidRequest })),
        totalReturn: promoReturnSchema,
        details: z.string().trim().max(MAX_PROMO_DETAILS_LENGTH, { error: text.promoDetailsTooLong(MAX_PROMO_DETAILS_LENGTH) }),
        visible: z.boolean(),
      })
      .refine(value => !value.bookingFrom || !value.bookingUntil || value.bookingFrom <= value.bookingUntil, { error: text.invalidDate, path: ["bookingUntil"] })
      .refine((values) => values.minDeposit <= values.maxDeposit, {
        error: text.maximumBelowMinimum,
        path: ["maxDeposit"],
      })
      .transform(({ minDeposit, maxDeposit, totalReturn, ...rest }) => ({
        ...rest,
        minDepositCents: minDeposit,
        maxDepositCents: maxDeposit,
        totalReturnBps: totalReturn,
      })),

    /** The pool page; withdrawals can't be blocked through their limits (see `src/lib/pool-settings.ts`). */
    paymentMethodAddressSchema: z.object(holderAddressFields).transform((value, context) => holderAddress(value, context)),
    paymentMethodHolderSchema: z.object({
      accountHolder: z.string().trim().min(1, { error: text.required }).max(120, { error: text.nameTooLong })
        .refine(isFullName, { error: text.fullNameRequired }),
    }),
    poolSettingsSchema: z
      .object({
        depositsOpen: z.boolean(),
        depositMin: amountSchema,
        depositMax: amountSchema,
        withdrawalMin: amountSchema.refine((amountCents) => amountCents <= HIGHEST_WITHDRAWAL_MIN_CENTS, {
          error: text.withdrawalMinTooHigh(format.currency(HIGHEST_WITHDRAWAL_MIN_CENTS)),
        }),
        withdrawalMax: amountSchema.refine((amountCents) => amountCents >= LOWEST_WITHDRAWAL_MAX_CENTS, {
          error: text.withdrawalMaxTooLow(format.currency(LOWEST_WITHDRAWAL_MAX_CENTS)),
        }),
        fixPoolWaitDays: z.string().trim().regex(/^\d{1,2}$/, { error: text.fixPoolWaitDays(MAX_FIX_POOL_WAIT_DAYS) })
          .transform(Number).refine((days) => days <= MAX_FIX_POOL_WAIT_DAYS, { error: text.fixPoolWaitDays(MAX_FIX_POOL_WAIT_DAYS) }),
        noticeDe: optionalNoticeSchema,
        noticeEn: optionalNoticeSchema,
      })
      .refine((values) => values.depositMin <= values.depositMax, {
        error: text.maximumBelowMinimum,
        path: ["depositMax"],
      })
      .transform(({ depositMin, depositMax, withdrawalMin, withdrawalMax, ...rest }) => ({
        ...rest,
        depositMinCents: depositMin,
        depositMaxCents: depositMax,
        withdrawalMinCents: withdrawalMin,
        withdrawalMaxCents: withdrawalMax,
      })),

    depositSchema: z.object({
      amount: amountSchema,
      method: paymentMethodSchema,
      asset: z.string().optional(),
      /** Who sends the money: the full name of the bank account or wallet holder (owner's rule, 18.12.2026). */
      payerName: z.string().trim().min(1, { error: text.required }).refine(isFullName, { error: text.fullNameRequired }),
      idempotencyKey: idempotencyKeySchema,
      promoOfferId: z.string().optional().transform((value) => value || undefined).pipe(z.uuid().optional()),
    }).refine(value => value.method === "bank_transfer" || DEPOSIT_COINS.some(coin => coin === value.asset), { path: ["asset"], error: text.invalidPaymentMethod }),

    /**
     * A pool account investors can send deposits to (Pool page): a label and optional note, then a bank account (holder
     * with IBAN, or account number with BIC and bank) or a deposit coin's address with optional memo. Needs the admin's
     * password.
     */
    depositAccountSchema: z.discriminatedUnion(
      "kind",
      [
        z.object({
          kind: z.literal("bank"),
          label: z.string().trim().min(1, { error: text.required }).max(80, { error: text.nameTooLong }),
          note: z.string().trim().max(300, { error: text.noteTooLong }).optional().transform((value) => value || null),
          ...bankFields,
          currentPassword: z.string().min(1, { error: text.required }).max(128, { error: text.passwordTooLong }),
        }),
        z.object({
          kind: z.literal("wallet"),
          label: z.string().trim().min(1, { error: text.required }).max(80, { error: text.nameTooLong }),
          note: z.string().trim().max(300, { error: text.noteTooLong }).optional().transform((value) => value || null),
          asset: z.enum(DEPOSIT_COINS, { error: text.invalidPaymentMethod }),
          walletAddress: walletAddressSchema,
          memo: z.string().optional(),
          currentPassword: z.string().min(1, { error: text.required }).max(128, { error: text.passwordTooLong }),
        }),
      ],
      { error: text.invalidPaymentMethod },
    ).transform((value, context) => (value.kind === "bank" ? bankAccount(value, context) : walletMemo(value, context))),

    /** A payout account saved on the profile: holder and IBAN for SEPA, coin and address for wallets and exchanges. */
    paymentMethodSchema: z.discriminatedUnion(
      "method",
      [
        z.object({
          method: z.literal("bank_transfer"),
          ...bankFields,
          ...holderAddressFields,
          currentPassword: z.string().min(1, { error: text.required }).max(128, { error: text.passwordTooLong }),
        }),
        z.object({
          method: z.literal(["crypto", "exchange"]),
          accountHolder: z.string().optional(),
          asset: z.enum(PAYOUT_COINS, { error: text.invalidPaymentMethod }),
          walletAddress: walletAddressSchema,
          memo: z.string().optional(),
          currentPassword: z.string().min(1, { error: text.required }).max(128, { error: text.passwordTooLong }),
        }),
      ],
      { error: text.invalidPaymentMethod },
    ).transform((value, context) => (value.method === "bank_transfer" ? bankAccount(value, context) : walletAccount(value, context)))
      .transform((value, context) => requireFullHolder(value, context))
      // A new bank payout account needs the holder's address, which the bank for payouts up to 800 € asks for.
      .transform((value, context) => (value.method === "bank_transfer" ? holderAddress(value, context) : value)),

    /** Bank payouts need an IBAN, crypto and exchange payouts a wallet address. */
    withdrawalSchema: z.discriminatedUnion(
      "method",
      [
        z.object({
          method: z.literal("bank_transfer"),
          amount: amountSchema,
          ...bankFields,
          // Copied from the saved method (the action checks it is there before).
          holderStreet: z.string().optional().transform((value) => value?.trim() || null),
          holderCity: z.string().optional().transform((value) => value?.trim() || null),
          idempotencyKey: idempotencyKeySchema,
        }),
        z.object({
          method: z.literal(["crypto", "exchange"]),
          amount: amountSchema,
          accountHolder: z.string().optional(),
          walletAddress: walletAddressSchema,
          asset: z.enum(PAYOUT_COINS, { error: text.invalidPaymentMethod }),
          memo: z.string().optional(),
          idempotencyKey: idempotencyKeySchema,
        }),
      ],
      { error: text.invalidPaymentMethod },
    ).transform((value, context) => (value.method === "bank_transfer" ? bankAccount(value, context) : walletAccount(value, context))),

    transferSchema: z.object({ amount: amountSchema, recipient: investorCodeSchema }),

    reviewSchema: z.object({
      recordId: z.uuid({ error: text.invalidRequest }),
      note: optionalNoteSchema,
    }),

    /** The admin records a deposit that arrived without a request (owner, 23.12.2026). */
    adminDepositSchema: z.object({
      userId: z.uuid({ error: text.invalidRequest }),
      amount: amountSchema,
      method: paymentMethodSchema,
      asset: z.string().optional().transform((value) => value || undefined),
      depositAccountId: z.string().optional().transform((value) => value || undefined).pipe(z.uuid({ error: text.invalidRequest }).optional()),
      receivedOn: z.iso.date({ error: text.invalidDate }),
      note: optionalNoteSchema,
      idempotencyKey: idempotencyKeySchema,
    }).refine((value) => value.method === "bank_transfer" || DEPOSIT_COINS.some((coin) => coin === value.asset), { path: ["asset"], error: text.invalidPaymentMethod }),

    reconcileSchema: z.object({
      recordId: z.uuid({ error: text.invalidRequest }),
      note: optionalNoteSchema,
      receivedOn: z.iso.date({ error: text.invalidDate }),
      /** Crypto: the euro amount that arrived; empty keeps the requested amount. */
      receivedAmount: z.union([z.literal("").transform(() => null), amountSchema]).nullable().default(null),
    }),

    returnPreviewSchema: z.object({
      month: monthSchema,
      rate: rateSchema,
    }),

    bookReturnSchema: z.object({
      month: monthSchema,
      rate: rateSchema,
      expectedTotalCents: z.coerce.number({ error: text.invalidRequest }).int({ error: text.invalidRequest }),
    }),

    reportRangeSchema: z.object({
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
    }),
  };
}

export type ValidationSchemas = ReturnType<typeof createSchemas>;

const schemaCache = new Map<Locale, ValidationSchemas>();

/** Schemas are built once per locale and reused. */
export function getSchemas(locale: Locale): ValidationSchemas {
  let schemas = schemaCache.get(locale);
  if (!schemas) {
    schemas = createSchemas(locale);
    schemaCache.set(locale, schemas);
  }
  return schemas;
}
