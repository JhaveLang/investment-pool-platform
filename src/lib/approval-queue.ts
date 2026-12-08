/** A request in the admin's approval queue: the account it belongs to and when it was made. */
export type QueueEntry = { accountId: string; createdAt: Date };

export type QueueGroup<Entry extends QueueEntry> = { accountId: string; entries: Entry[] };

/**
 * The queue per investor account: each group's requests newest first, and the groups ordered by their newest request,
 * so the account with the latest request comes first.
 */
export function groupByAccount<Entry extends QueueEntry>(entries: readonly Entry[]): QueueGroup<Entry>[] {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries.toSorted((left, right) => right.createdAt.getTime() - left.createdAt.getTime())) {
    const groupEntries = groups.get(entry.accountId) ?? [];
    groupEntries.push(entry);
    groups.set(entry.accountId, groupEntries);
  }
  return [...groups].map(([accountId, groupEntries]) => ({ accountId, entries: groupEntries }));
}

/** "Sven K. (01SK04) · 250,00 € · EZ-…": the request as the review confirmation repeats it. */
export function reviewSummary(row: { investorName: string; investorCode: string | null; reference: string }, amount: string): string {
  return [row.investorCode ? `${row.investorName} (${row.investorCode})` : row.investorName, amount, row.reference].join(" · ");
}
