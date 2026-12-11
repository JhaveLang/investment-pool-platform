/** "Jave Ricablanca" → "JR": the round badge in front of a person (letters only, so "Max 2" → "M"). */
export function initials(name: string): string {
  const letters = name.split(/\s+/).filter((part) => /^\p{L}/u.test(part)).slice(0, 2).map((part) => part[0]);
  return (letters.join("") || name.slice(0, 1)).toUpperCase();
}
