import { Popup } from "@/components/ui/popup";
import { buttonStyles } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/cn";
import type { KontenRow } from "@/lib/konten-figures";
import { statementVarianceCents, type StatementFigures, type StatementMovement } from "@/lib/statements";
import { paymentLabel, WALLET_CODES } from "@/lib/payment-rails";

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

/** How many movements the cell shows before "+N"; the popup lists them all. */
const TRIMMED_MOVEMENTS = 2;

function MovementAmount({ movement, label }: { movement: StatementMovement; label: string }) {
  return <span className={cn("amount", movement.amountCents < 0 ? "text-loss" : "text-gain")}>{label}</span>;
}

type StatementMovementsProps = {
  movements: StatementMovement[];
  investorName: string;
  periodLabel: string;
};

/**
 * The month's movements, newest first, trimmed to one line ("+1.074,00 € (26.09.) … +2"); a click opens
 * a popup with all of them, their reference and status, and the booked total. Open requests are marked.
 */
export async function StatementMovements({ movements, investorName, periodLabel }: StatementMovementsProps) {
  const { messages, format } = await getI18n();
  if (movements.length === 0) {
    return <span className="text-subtle">{messages.common.emptyValue}</span>;
  }
  const text = messages.admin.investorMonth;
  const hidden = movements.length - TRIMMED_MOVEMENTS;
  const sum = (list: StatementMovement[]) => list.reduce((total, movement) => total + movement.amountCents, 0);
  const booked = movements.filter((movement) => movement.booked);
  const open = movements.filter((movement) => movement.pending && !movement.booked);

  return (
    <Popup
      title={text.miscTitle(periodLabel)}
      description={text.miscDescription(investorName)}
      triggerLabel={text.showMisc(investorName, periodLabel)}
      triggerClassName={buttonStyles({ variant: "ghost", size: "sm", className: "-mx-1.5 gap-3 px-1.5 text-left font-normal whitespace-nowrap" })}
      trigger={
        <>
          {movements.slice(0, TRIMMED_MOVEMENTS).map((movement) => (
            <span key={`${movement.kind}-${movement.reference}`}>
              <MovementAmount movement={movement} label={format.signedCurrency(movement.amountCents)} />{" "}
              <abbr title={paymentLabel(messages.paymentMethods, movement.walletType)}>{WALLET_CODES[movement.walletType]}</abbr>{" "}
              <span className="text-subtle">
                ({format.dayMonth(movement.valueDate)}
                {movement.pending ? `, ${text.pending}` : ""})
              </span>
            </span>
          ))}
          {hidden > 0 ? (
            <span className="rounded-full bg-raised px-2 py-0.5 text-xs font-semibold text-muted">
              {text.more(hidden)}
            </span>
          ) : null}
        </>
      }
    >
      <ul className="divide-y divide-line border-y border-line">
        {movements.map((movement) => (
          <li key={`${movement.kind}-${movement.reference}`} className="flex items-start justify-between gap-4 py-2.5 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-fg">{messages.entryTypes[movement.kind]} · {paymentLabel(messages.paymentMethods, movement.walletType)}</p>
              <p className="text-xs text-subtle">
                {format.calendarDate(movement.valueDate)}
                {/* A partner commission (PV) has only an internal link as reference; it isn't shown. */}
                {movement.kind === "partner_commission" ? null : <> · <span className="reference">{movement.reference}</span></>}
              </p>
            </div>
            <div className="text-right">
              <p className="font-medium whitespace-nowrap">
                <MovementAmount movement={movement} label={format.signedCurrency(movement.amountCents)} />
              </p>
              <p className="text-xs text-subtle">
                {movement.kind === "deposit"
                  ? messages.depositStatus[movement.status]
                  : movement.kind === "withdrawal" ? messages.withdrawalStatus[movement.status] : messages.admin.promos.statusBooked}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">{text.bookedTotal}</dt>
          <dd className="amount font-semibold text-fg">{format.signedCurrency(sum(booked))}</dd>
        </div>
        {open.length > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{text.pendingTotal}</dt>
            <dd className="amount text-muted">{format.signedCurrency(sum(open))}</dd>
          </div>
        ) : null}
      </dl>
    </Popup>
  );
}

const signedTone = (cents: number) => (cents < 0 ? "text-loss" : "text-gain");

/**
 * "Sonstiges" for a month shown from the Konten page, like the booked movements: the month's dated entries of the
 * investor's Konten note trimmed to one line; a click opens a popup with all of them, the change in balance without the
 * return, and the full miscellaneous text. The popup doesn't mention where the figures come from.
 */
export async function KontenMovements({ row, investorName, periodLabel }: { row: KontenRow; investorName: string; periodLabel: string }) {
  const { messages, format } = await getI18n();
  const text = messages.admin.investorMonth;
  const net = row.otherCents || null;
  if (row.items.length === 0 && net === null && !row.notes) {
    return <span className="text-subtle">{messages.common.emptyValue}</span>;
  }
  const hidden = row.items.length - TRIMMED_MOVEMENTS;
  return (
    <Popup
      title={text.miscTitle(periodLabel)}
      description={text.kontenMiscDescription(investorName)}
      triggerLabel={text.showMisc(investorName, periodLabel)}
      triggerClassName={buttonStyles({ variant: "ghost", size: "sm", className: "-mx-1.5 gap-3 px-1.5 text-left font-normal whitespace-nowrap" })}
      trigger={row.items.length === 0 && net === null ? (
        <span className="text-muted underline decoration-dotted underline-offset-2">{text.kontenNoteOnly}</span>
      ) : row.items.length > 0 ? (
        <>
          {row.items.slice(0, TRIMMED_MOVEMENTS).map((item, index) => (
            <span key={index}>
              <span className={cn("amount", signedTone(item.amountCents))}>{format.signedCurrency(item.amountCents)}</span>
              {item.code ? ` ${item.code}` : ""} <span className="text-subtle">({item.day})</span>
            </span>
          ))}
          {hidden > 0 ? <span className="rounded-full bg-raised px-2 py-0.5 text-xs font-semibold text-muted">{text.more(hidden)}</span> : null}
        </>
      ) : (
        <span className={cn("amount font-medium", signedTone(net ?? 0))}>{format.signedCurrency(net ?? 0)}</span>
      )}
    >
      {/* The owner's complete note first, large: it is the original record the month's figures come from. */}
      {row.notes ? (
        <section className="mb-4 rounded-xl border border-accent-400/30 bg-raised p-4">
          <h3 className="label-caps flex items-center gap-1.5 text-accent-400">
            <Icon name="file" className="size-4" />
            {text.kontenFullNote}
          </h3>
          <p className="mt-2 text-base leading-relaxed font-medium break-words whitespace-pre-line text-fg">{row.notes}</p>
        </section>
      ) : null}
      {row.items.length > 0 ? (
        <ul className="divide-y divide-line border-y border-line">
          {row.items.map((item, index) => (
            <li key={index} className="flex items-start justify-between gap-4 py-2.5 text-sm">
              <div className="min-w-0">
                {/* Unlabelled entries: a minus amount is a withdrawal, a plus amount a deposit. */}
                <p className="font-medium text-fg">
                  {[item.label || messages.entryTypes[item.amountCents < 0 ? "withdrawal" : "deposit"], item.code].filter(Boolean).join(" · ")}
                </p>
                <p className="text-xs text-subtle">{item.day}</p>
              </div>
              <p className={cn("amount font-medium whitespace-nowrap", signedTone(item.amountCents))}>{format.signedCurrency(item.amountCents)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{text.kontenNoDatedEntries}</p>
      )}
      <dl className="mt-3 space-y-1 text-sm">
        {net !== null ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{text.kontenNetChange}</dt>
            <dd className="amount font-semibold text-fg">{format.signedCurrency(net)}</dd>
          </div>
        ) : null}
      </dl>
    </Popup>
  );
}
