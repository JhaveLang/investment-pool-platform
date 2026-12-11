import type { ReactNode } from "react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { PagedList } from "@/components/ui/list-pager";
import { Popup } from "@/components/ui/popup";
import { buttonStyles } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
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

/** The window's key figure, top right: a caption, the signed total in its colour, and an optional note below. */
function HeaderTotal({ label, amount, cents, note }: { label: string; amount: string; cents: number; note?: string }) {
  return (
    <>
      <p className="label-caps text-muted">{label}</p>
      <p className={cn("amount font-display text-2xl leading-tight font-bold tabular-nums", cents < 0 ? "text-loss" : cents > 0 ? "text-gain" : "text-fg")}>{amount}</p>
      {note ? <p className="mt-0.5 text-xs text-muted">{note}</p> : null}
    </>
  );
}

/** One movement: an icon for its kind, what it is and when, and the amount with its status on the right. */
function MovementRow({ icon, cents, title, detail, amount, status }: { icon: IconName; cents: number; title: string; detail: string; amount: string; status?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-raised">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", cents < 0 ? "bg-loss/10 text-loss" : "bg-gain/10 text-gain")}>
        <Icon name={icon} className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-fg">{title}</p>
        <p className="truncate text-xs text-muted">{detail}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className={cn("amount text-sm font-semibold whitespace-nowrap tabular-nums", cents < 0 ? "text-loss" : "text-gain")}>{amount}</span>
        {status}
      </div>
    </li>
  );
}

const MOVEMENT_ICONS: Record<StatementMovement["kind"], IconName> = {
  deposit: "arrowDownLeft",
  withdrawal: "arrowUpRight",
  transfer_in: "swap",
  transfer_out: "swap",
  partner_commission: "percent",
  promo_transfer: "percent",
  promo_principal_return: "percent",
  promo_return: "percent",
  opening_balance: "wallet",
};

/** Booked green, still open amber, anything else neutral. */
function movementTone(movement: StatementMovement): BadgeTone {
  if (movement.booked) return "success";
  return movement.pending ? "warning" : "neutral";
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
      aside={
        <HeaderTotal
          label={text.bookedTotal}
          amount={format.signedCurrency(sum(booked))}
          cents={sum(booked)}
          note={open.length > 0 ? `${text.pendingTotal}: ${format.signedCurrency(sum(open))}` : undefined}
        />
      }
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
      <PagedList
        className="-mx-2 flex flex-col gap-0.5"
        items={movements.map((movement) => (
          <MovementRow
            key={`${movement.kind}-${movement.reference}`}
            icon={MOVEMENT_ICONS[movement.kind]}
            cents={movement.amountCents}
            title={messages.entryTypes[movement.kind]}
            detail={`${paymentLabel(messages.paymentMethods, movement.walletType)} · ${format.calendarDate(movement.valueDate)}`}
            amount={format.signedCurrency(movement.amountCents)}
            status={
              <Badge tone={movementTone(movement)}>
                {movement.kind === "deposit"
                  ? messages.depositStatus[movement.status]
                  : movement.kind === "withdrawal" ? messages.withdrawalStatus[movement.status] : messages.admin.promos.statusBooked}
              </Badge>
            }
          />
        ))}
      />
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
      aside={net !== null ? <HeaderTotal label={text.kontenNetChange} amount={format.signedCurrency(net)} cents={net} /> : undefined}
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
        <PagedList
          className="-mx-2 flex flex-col gap-0.5"
          items={row.items.map((item, index) => (
            <MovementRow
              key={index}
              icon={item.amountCents < 0 ? "arrowUpRight" : "arrowDownLeft"}
              cents={item.amountCents}
              // Unlabelled entries: a minus amount is a withdrawal, a plus amount a deposit.
              title={item.label || messages.entryTypes[item.amountCents < 0 ? "withdrawal" : "deposit"]}
              detail={[item.code, item.day].filter(Boolean).join(" · ")}
              amount={format.signedCurrency(item.amountCents)}
            />
          ))}
        />
      ) : (
        <p className="text-sm text-muted">{text.kontenNoDatedEntries}</p>
      )}
    </Popup>
  );
}
