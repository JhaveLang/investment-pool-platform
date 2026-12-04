import { desc, eq } from "drizzle-orm";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHeaderCell } from "@/components/ui/table";
import { getI18n } from "@/i18n/server";
import { parseAmountToCents } from "@/lib/money";
import { getDb } from "@/server/db/client";
import { publishedAccountStatements } from "@/server/db/schema";

/** Called with the authenticated investor's account ID or from the guarded admin detail page. */
export async function PublishedStatements({ accountId, className }: { accountId: string; className?: string }) {
  const sheets = await getDb().select().from(publishedAccountStatements)
    .where(eq(publishedAccountStatements.accountId, accountId)).orderBy(desc(publishedAccountStatements.latestBalanceDate));
  if (!sheets.length) return null;
  const { messages, format } = await getI18n();
  const text = messages.publishedStatement;
  const amount = (raw: string | null) => {
    if (!raw) return messages.common.emptyValue;
    const negative = raw.startsWith("-");
    const cents = parseAmountToCents(negative ? raw.slice(1) : raw, "de");
    return cents === null ? <span>{raw} <small>({text.review})</small></span> : format.currency(negative ? -cents : cents);
  };

  return sheets.map(sheet => (
    <Card key={sheet.latestBalanceDate} className={className}>
      <CardHeader title={text.title} description={text.description} icon="list" />
      {/* Phones: one card per balance date, so every figure stays readable without scrolling sideways. */}
      <ul className="flex flex-col gap-2 px-3 pb-3 sm:hidden">
        {sheet.months.map(month => (
          <li key={month.balanceDate} className="rounded-xl bg-raised p-3">
            <p className="label-caps text-subtle">{text.date} {format.calendarDate(month.balanceDate)}</p>
            <dl className="mt-1.5 grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted">{text.balance}</dt>
              <dd className="text-right font-semibold text-fg tabular-nums">{amount(month.opening)}</dd>
              <dt className="text-muted">{text.earned}</dt>
              <dd className="text-right text-muted tabular-nums">{amount(month.earned)}</dd>
            </dl>
          </li>
        ))}
      </ul>
      <Table className="hidden sm:table">
        <thead><tr>
          <TableHeaderCell>{text.date}</TableHeaderCell>
          <TableHeaderCell className="text-right">{text.balance}</TableHeaderCell>
          <TableHeaderCell className="text-right">{text.earned}</TableHeaderCell>
        </tr></thead>
        <TableBody>
          {sheet.months.map(month => (
            <tr key={month.balanceDate}>
              <TableCell>{format.calendarDate(month.balanceDate)}</TableCell>
              <TableCell className="text-right tabular-nums">{amount(month.opening)}</TableCell>
              <TableCell className="text-right tabular-nums">{amount(month.earned)}</TableCell>
            </tr>
          ))}
        </TableBody>
      </Table>
      {sheet.notes && <CardContent className="pt-3 text-sm">
        <p className="font-semibold">{text.notes}</p>
        <p className="whitespace-pre-line break-words text-muted">{sheet.notes}</p>
      </CardContent>}
    </Card>
  ));
}
