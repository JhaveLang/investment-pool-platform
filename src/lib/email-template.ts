/**
 * Email templates the team edits in the admin. Plain text with placeholders in square brackets that the system fills
 * in for each investor: [Name], [ID] and [Passwort].
 */

/** Where the admin manages the templates (under Online-Zugang, whose mailing sends them). */
export const EMAIL_TEMPLATES_PATH = "/admin/investors/access/templates";

export const TEMPLATE_PLACEHOLDERS = { name: "[Name]", investorCode: "[ID]", password: "[Passwort]" } as const;

export type TemplateValues = Record<keyof typeof TEMPLATE_PLACEHOLDERS, string>;

/** Without these an investor couldn't sign in, so every template must contain them. */
export const REQUIRED_PLACEHOLDERS = [TEMPLATE_PLACEHOLDERS.investorCode, TEMPLATE_PLACEHOLDERS.password] as const;

export const MAX_TEMPLATE_NAME_LENGTH = 120;
export const MAX_TEMPLATE_SUBJECT_LENGTH = 200;
export const MAX_TEMPLATE_BODY_LENGTH = 20_000;

const KNOWN = new Set<string>(Object.values(TEMPLATE_PLACEHOLDERS));
const TOKEN = /\[[^\[\]\n]{1,40}\]/g;
const PLACEHOLDER = /\[(?:Name|ID|Passwort)\]/g;
const KEY_OF = Object.fromEntries(Object.entries(TEMPLATE_PLACEHOLDERS).map(([key, token]) => [token, key])) as Record<string, keyof TemplateValues>;

/** Text as the browser sends it from a text box (CRLF line ends) stored with plain line ends. */
export function normalizeTemplateText(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/** Fills the placeholders in one pass, so a name that contains "[ID]" can't be filled in again. */
export function fillPlaceholders(text: string, values: TemplateValues): string {
  return text.replace(PLACEHOLDER, (token) => values[KEY_OF[token]]);
}

export function renderTemplate(template: { subject: string; body: string }, values: TemplateValues) {
  return { subject: fillPlaceholders(template.subject, values), text: fillPlaceholders(template.body, values) };
}

export type TemplateProblem = { kind: "missing"; placeholders: string[] } | { kind: "unknown"; token: string };

/**
 * What would make the template unsafe to send: a required placeholder missing from the text, or a bracketed word
 * that isn't a placeholder (most likely a typo like "[Pasword]", which would otherwise go out literally).
 */
export function templateProblems(subject: string, body: string): TemplateProblem[] {
  // A typo first: "[Pasword]" explains a missing "[Passwort]" better than the missing one alone.
  const problems: TemplateProblem[] = [];
  for (const token of new Set([...`${subject}\n${body}`.matchAll(TOKEN)].map((match) => match[0]))) {
    if (!KNOWN.has(token)) problems.push({ kind: "unknown", token });
  }
  const missing = REQUIRED_PLACEHOLDERS.filter((token) => !body.includes(token));
  if (missing.length > 0) problems.push({ kind: "missing", placeholders: missing });
  return problems;
}
