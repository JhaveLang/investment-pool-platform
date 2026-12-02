export const LEGAL_PAGE_KEYS = ["imprint", "privacy"] as const;
export type LegalPage = (typeof LEGAL_PAGE_KEYS)[number];
