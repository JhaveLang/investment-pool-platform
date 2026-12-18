export type DomainErrorCode =
  | "INSUFFICIENT_FUNDS"
  | "ALREADY_PROCESSED"
  | "NOT_FOUND"
  | "EMAIL_TAKEN"
  | "INVESTOR_CODE_TAKEN"
  | "ACCOUNT_MISSING"
  | "MINIMUM_TERM"
  | "INVALID_RECEIPT_DATE"
  | "INVALID_MATURITY_DATE"
  | "MATURITY_ALREADY_BOOKED"
  | "PERIOD_NOT_ENDED"
  | "PERIOD_ALREADY_BOOKED"
  | "PERIOD_OUT_OF_ORDER"
  | "UNRECONCILED_DEPOSITS"
  | "PREVIEW_OUTDATED"
  | "WRONG_PASSWORD"
  | "ACCOUNT_DEACTIVATED"
  | "PRINCIPAL_CAP"
  | "SEPA_RANGE"
  | "ASSET_REQUIRED"
  | "PAYOUT_MIN"
  | "PAYOUT_WEEK"
  | "PAYOUT_SEPA"
  | "POOL_LIMIT"
  | "PLAN_AMOUNT"
  | "INVALID_REFERRAL"
  | "TRANSFER_REVIEW_STALE"
  | "INVALID_RECIPIENT"
  | "DEPOSITS_CLOSED"
  | "PROMO_NOT_BOOKABLE"
  | "PROMO_WAIT_AFTER_DEPOSIT"
  | "PROMO_DEPOSIT_LIMIT"
  | "PROMO_AMOUNT_INVALID"
  | "PROMO_INSUFFICIENT_STANDARD_BALANCE"
  | "PAYMENT_METHOD_LIMIT"
  | "PAYMENT_METHOD_DUPLICATE"
  | "PAYMENT_METHOD_IN_USE"
  | "PAYMENT_METHOD_REQUIRED"
  | "DEPOSIT_ACCOUNT_IN_USE"
  | "DEPOSIT_ACCOUNT_REQUIRED"
  | "DEPOSIT_ACCOUNT_AMOUNT"
  | "SAVINGS_PLAN_EXISTS"
  | "SAVINGS_DAY_INVALID"
  | "TEMPLATE_CHANGED"
  | "TEMPLATE_ACTIVE"
  | "TEMPLATE_LAST"
  | "TEMPLATE_INVALID"
  | "MAIL_UNAVAILABLE"
  | "NO_TEST_ADDRESS";

/**
 * An expected business rule violation. Server actions translate the code into a
 * localised message for the user; anything else is treated as an unexpected error.
 */
export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode) {
    super(code);
    this.name = "DomainError";
    this.code = code;
  }
}
