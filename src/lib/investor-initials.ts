/**
 * The two letters in a new investor ID (the owner's request, 22 December 2026): the first letter of the first name and
 * of the last name, as in the old IDs ("Rüdiger & Gabriele G." → "RG", "Marvin Frank Kempf" → "MK"). Umlauts and
 * accents count as their plain letter; a single name gives its first two letters, no letters at all "XX".
 */
export function investorInitials(fullName: string): string {
  const words = fullName
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ß/g, "SS")
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter(Boolean);
  if (words.length === 0) return "XX";
  if (words.length === 1) return (words[0] + "X").slice(0, 2);
  return words[0][0] + words[words.length - 1][0];
}

/** Puts the initials into the counter's next ID: "960003" with "Marvin Frank Kempf" → "96MK03". Other IDs stay as they are. */
export function withInitials(sequentialCode: string, fullName: string): string {
  const match = /^(\d{2,})00(0[1-4])$/.exec(sequentialCode);
  return match ? `${match[1]}${investorInitials(fullName)}${match[2]}` : sequentialCode;
}
