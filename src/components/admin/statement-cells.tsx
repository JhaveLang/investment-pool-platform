import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/cn";
import type { KontenRow } from "@/lib/konten-figures";
import { statementVarianceCents, type StatementFigures, type StatementMovement } from "@/lib/statements";
import { KontenMovementsPanel, KontenMovementsWindow, StatementMovementsPanel, StatementMovementsWindow, type WindowMovement } from "./misc-windows";

/** An amount of the monthly statement, or "–" when there is none (nothing booked yet, return not booked). */
export async function StatementAmount({ cents, signed = false }: { cents: number | null; signed?: boolean }) {
  const { messages, format } = await getI18n();
  if (cents === null) {
    return <span className="text-subtle">{messages.common.emptyValue}</span>;
  }
  if (!signed) {
    return <span className="amount">{format.currency(cents)}</span>;
  }
  return (
    <span className={cn("amount font-medium", cents < 0 ? "text-loss" : "text-gain")}>
      {format.signedCurrency(cents)}
    </span>
  );
}

export async function StatementClosingAmount({ statement }: { statement?: StatementFigures }) {
  const difference = statement ? statementVarianceCents(statement) : 0;
  const amount = <StatementAmount cents={statement?.closingCents ?? null} />;
  if (difference === 0) return amount;
  const { messages, format } = await getI18n();
  return (
    <>
      {amount}
      <span className="block text-xs font-medium text-loss">{messages.csv.reviewDifference(format.signedCurrency(difference))}</span>
    </>
  );
}

/** The month's movements and their window; only plain data goes to the browser, without reference numbers. */
export function StatementMovements({ movements, investorName, periodLabel }: { movements: StatementMovement[]; investorName: string; periodLabel: string }) {
  const plain = movements.map(({ kind, status, walletType, valueDate, amountCents, pending, booked }) =>
    ({ kind, status, walletType, valueDate, amountCents, pending, booked }) as WindowMovement);
  return <StatementMovementsWindow movements={plain} investorName={investorName} periodLabel={periodLabel} />;
}

/** "Sonstiges" from the Konten page and its window, with only the data the window needs. */
export function KontenMovements({ row, investorName, periodLabel }: { row: KontenRow; investorName: string; periodLabel: string }) {
  const items = row.items.map(({ amountCents, code, day, label }) => ({ amountCents, code, day, label }));
  return <KontenMovementsWindow items={items} notes={row.notes} otherCents={row.otherCents} investorName={investorName} periodLabel={periodLabel} />;
}

const plainMovements = (movements: StatementMovement[]) => movements.map(({ kind, status, walletType, valueDate, amountCents, pending, booked }) =>
  ({ kind, status, walletType, valueDate, amountCents, pending, booked }) as WindowMovement);

/** The month's movements in place (the investor window), without reference numbers. */
export function StatementMovementsInline({ movements, emptyText }: { movements: StatementMovement[]; emptyText: string }) {
  return <StatementMovementsPanel movements={plainMovements(movements)} emptyText={emptyText} />;
}

/** "Sonstiges" from the Konten page in place (the investor window). */
export function KontenMovementsInline({ row }: { row: KontenRow }) {
  const items = row.items.map(({ amountCents, code, day, label }) => ({ amountCents, code, day, label }));
  return <KontenMovementsPanel items={items} notes={row.notes} otherCents={row.otherCents} />;
}
