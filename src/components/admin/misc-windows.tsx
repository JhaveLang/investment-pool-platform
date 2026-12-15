"use client";

import { useState, type ReactNode } from "react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { PagedList } from "@/components/ui/list-pager";
import { Popup } from "@/components/ui/popup";
import { segmentGroupStyles, segmentStyles } from "@/components/ui/segmented";
import { useFormatter, useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { KontenNoteItem } from "@/lib/konten-figures";
import { paymentLabel, WALLET_CODES } from "@/lib/payment-rails";
import type { StatementMovement } from "@/lib/statements";

type WithoutReference<T> = T extends unknown ? Omit<T, "reference"> : never;
/** A movement as the window shows it: no reference number is sent to the browser. */
export type WindowMovement = WithoutReference<StatementMovement>;

/** How many movements the cell shows before "+N"; the window lists them all. */
const TRIMMED_MOVEMENTS = 2;
const triggerStyles = buttonStyles({ variant: "ghost", size: "sm", className: "-mx-1.5 gap-3 px-1.5 text-left font-normal whitespace-nowrap" });
const signedTone = (cents: number) => (cents < 0 ? "text-loss" : "text-gain");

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
        <span className={cn("amount text-sm font-semibold whitespace-nowrap tabular-nums", signedTone(cents))}>{amount}</span>
        {status}
      </div>
    </li>
  );
}

const MOVEMENT_ICONS: Record<WindowMovement["kind"], IconName> = {
  deposit: "arrowDownLeft",
  withdrawal: "arrowUpRight",
  transfer_in: "swap",
  transfer_out: "swap",
  partner_commission: "percent",
  commission_correction: "percent",
  promo_transfer: "percent",
  promo_principal_return: "percent",
  promo_return: "percent",
  fix_pool_maturity: "percent",
  opening_balance: "wallet",
};

/** Booked green, still open amber, anything else neutral. */
function movementTone(movement: WindowMovement): BadgeTone {
  if (movement.booked) return "success";
  return movement.pending ? "warning" : "neutral";
}

type Tab<Key extends string> = { key: Key; label: string; count: number; cents: number };

/**
 * Tabs above a window's list ("Alle", "PV", "Einzahlungen" …), each with its count; only kinds that occur in the month
 * get a tab, and none show when everything is of one kind. Below them, the selected kind's number and total.
 */
function MovementTabs<Key extends string>({ tabs, active, onSelect, bookedOnly = false }: { tabs: Tab<Key>[]; active: Key; onSelect: (key: Key) => void; bookedOnly?: boolean }) {
  const text = useMessages().admin.investorMonth;
  const format = useFormatter();
  const selected = tabs.find((tab) => tab.key === active) ?? tabs[0];
  if (tabs.length <= 2) return null;
  return (
    <div className="mb-3 flex flex-col gap-2">
      <div role="tablist" aria-label={text.tabsLabel} className={segmentGroupStyles}>
        {tabs.map((tab) => (
          <button key={tab.key} type="button" role="tab" aria-selected={tab.key === active} onClick={() => onSelect(tab.key)} className={segmentStyles(tab.key === active)}>
            {tab.label}
            <span className="text-xs font-normal tabular-nums opacity-70">{tab.count}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">{(bookedOnly ? text.tabSummaryBooked : text.tabSummary)(selected.count, format.signedCurrency(selected.cents))}</p>
    </div>
  );
}

type MovementTab = "all" | "pv" | "deposit" | "withdrawal" | "transfer" | "fixed" | "opening";

const MOVEMENT_TAB: Record<WindowMovement["kind"], Exclude<MovementTab, "all">> = {
  partner_commission: "pv",
  commission_correction: "pv",
  deposit: "deposit",
  withdrawal: "withdrawal",
  transfer_in: "transfer",
  transfer_out: "transfer",
  promo_transfer: "fixed",
  promo_principal_return: "fixed",
  promo_return: "fixed",
  fix_pool_maturity: "fixed",
  opening_balance: "opening",
};

/** The window's list with its tabs; built when the window opens. */
function StatementMovementsContent({ movements }: { movements: WindowMovement[] }) {
  const messages = useMessages();
  const format = useFormatter();
  const text = messages.admin.investorMonth;
  const [active, setActive] = useState<MovementTab>("all");
  const order: MovementTab[] = ["all", "pv", "deposit", "withdrawal", "transfer", "fixed", "opening"];
  const tabs = order
    .map((key) => {
      const list = key === "all" ? movements : movements.filter((movement) => MOVEMENT_TAB[movement.kind] === key);
      // Only booked amounts count, as in the window's "Summe gebucht".
      const booked = list.filter((movement) => movement.booked);
      return { key, label: text.tabs[key], count: list.length, cents: booked.reduce((total, movement) => total + movement.amountCents, 0) };
    })
    .filter((tab) => tab.key === "all" || tab.count > 0);
  const shown = active === "all" ? movements : movements.filter((movement) => MOVEMENT_TAB[movement.kind] === active);
  const statusOf = (movement: WindowMovement) =>
    movement.kind === "deposit"
      ? messages.depositStatus[movement.status]
      : movement.kind === "withdrawal" ? messages.withdrawalStatus[movement.status] : messages.admin.promos.statusBooked;
  return (
    <>
      <MovementTabs tabs={tabs} active={active} onSelect={setActive} bookedOnly />
      <PagedList
        key={active}
        className="-mx-2 flex flex-col gap-0.5"
        items={shown.map((movement, index) => (
          <MovementRow
            key={index}
            icon={MOVEMENT_ICONS[movement.kind]}
            cents={movement.amountCents}
            title={messages.entryTypes[movement.kind]}
            detail={`${paymentLabel(messages.paymentMethods, movement.walletType)} · ${format.calendarDate(movement.valueDate)}`}
            amount={format.signedCurrency(movement.amountCents)}
            status={<Badge tone={movementTone(movement)}>{statusOf(movement)}</Badge>}
          />
        ))}
      />
    </>
  );
}

/**
 * The month's movements, newest first, trimmed to one line ("+1.074,00 € (26.09.) … +2"); a click opens a window
 * with all of them, their status, and the booked total. The list is built only when the window opens.
 */
export function StatementMovementsWindow({ movements, investorName, periodLabel }: { movements: WindowMovement[]; investorName: string; periodLabel: string }) {
  const messages = useMessages();
  const format = useFormatter();
  if (movements.length === 0) return <span className="text-subtle">{messages.common.emptyValue}</span>;
  const text = messages.admin.investorMonth;
  const hidden = movements.length - TRIMMED_MOVEMENTS;
  const sum = (list: WindowMovement[]) => list.reduce((total, movement) => total + movement.amountCents, 0);
  const booked = movements.filter((movement) => movement.booked);
  const open = movements.filter((movement) => movement.pending && !movement.booked);
  return (
    <Popup
      fixedHeight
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
      triggerClassName={triggerStyles}
      trigger={
        <>
          {movements.slice(0, TRIMMED_MOVEMENTS).map((movement, index) => (
            <span key={index}>
              <span className={cn("amount", signedTone(movement.amountCents))}>{format.signedCurrency(movement.amountCents)}</span>{" "}
              <abbr title={paymentLabel(messages.paymentMethods, movement.walletType)}>{WALLET_CODES[movement.walletType]}</abbr>{" "}
              <span className="text-subtle">
                ({format.dayMonth(movement.valueDate)}
                {movement.pending ? `, ${text.pending}` : ""})
              </span>
            </span>
          ))}
          {hidden > 0 ? <span className="rounded-full bg-raised px-2 py-0.5 text-xs font-semibold text-muted">{text.more(hidden)}</span> : null}
        </>
      }
    >
      {() => <StatementMovementsContent movements={movements} />}
    </Popup>
  );
}

type KontenTab = "all" | "deposit" | "withdrawal" | "fixed";
const kontenTabOf = (item: KontenNoteItem): Exclude<KontenTab, "all"> =>
  /fix/i.test(item.label) ? "fixed" : item.amountCents < 0 ? "withdrawal" : "deposit";

/** The Konten entries with their tabs; built when the window opens. */
function KontenItemsContent({ items }: { items: KontenNoteItem[] }) {
  const messages = useMessages();
  const format = useFormatter();
  const text = messages.admin.investorMonth;
  const [active, setActive] = useState<KontenTab>("all");
  const tabs = (["all", "deposit", "withdrawal", "fixed"] as const)
    .map((key) => {
      const list = key === "all" ? items : items.filter((item) => kontenTabOf(item) === key);
      return { key, label: text.tabs[key], count: list.length, cents: list.reduce((total, item) => total + item.amountCents, 0) };
    })
    .filter((tab) => tab.key === "all" || tab.count > 0);
  const shown = active === "all" ? items : items.filter((item) => kontenTabOf(item) === active);
  return (
    <>
      <MovementTabs tabs={tabs} active={active} onSelect={setActive} />
      <PagedList
        key={active}
        className="-mx-2 flex flex-col gap-0.5"
        items={shown.map((item, index) => (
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
    </>
  );
}

type KontenWindowProps = { items: KontenNoteItem[]; notes: string; otherCents: number | null; investorName: string; periodLabel: string };

/**
 * "Sonstiges" for a month shown from the Konten page: the month's dated entries of the investor's Konten note trimmed
 * to one line; a click opens a window with the complete note first, then all entries and the change in balance
 * without the return. The window's content is built only when it opens.
 */
export function KontenMovementsWindow({ items, notes, otherCents, investorName, periodLabel }: KontenWindowProps) {
  const messages = useMessages();
  const format = useFormatter();
  const text = messages.admin.investorMonth;
  const net = otherCents || null;
  if (items.length === 0 && net === null && !notes) return <span className="text-subtle">{messages.common.emptyValue}</span>;
  const hidden = items.length - TRIMMED_MOVEMENTS;
  return (
    <Popup
      fixedHeight
      title={text.miscTitle(periodLabel)}
      description={text.kontenMiscDescription(investorName)}
      aside={net !== null ? <HeaderTotal label={text.kontenNetChange} amount={format.signedCurrency(net)} cents={net} /> : undefined}
      triggerLabel={text.showMisc(investorName, periodLabel)}
      triggerClassName={triggerStyles}
      trigger={items.length === 0 && net === null ? (
        <span className="text-muted underline decoration-dotted underline-offset-2">{text.kontenNoteOnly}</span>
      ) : items.length > 0 ? (
        <>
          {items.slice(0, TRIMMED_MOVEMENTS).map((item, index) => (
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
      {() => <KontenNoteAndItems items={items} notes={notes} />}
    </Popup>
  );
}

/** The owner's complete note first, large (the original record the month's figures come from), then the entries. */
function KontenNoteAndItems({ items, notes }: { items: KontenNoteItem[]; notes: string }) {
  const text = useMessages().admin.investorMonth;
  return (
    <>
      {notes ? (
        <section className="mb-4 rounded-xl border border-accent-400/30 bg-raised p-4">
          <h3 className="label-caps flex items-center gap-1.5 text-accent-400">
            <Icon name="file" className="size-4" />
            {text.kontenFullNote}
          </h3>
          <p className="mt-2 text-base leading-relaxed font-medium break-words whitespace-pre-line text-fg">{notes}</p>
        </section>
      ) : null}
      {items.length > 0 ? (
        <KontenItemsContent items={items} />
      ) : (
        <p className="text-sm text-muted">{text.kontenNoDatedEntries}</p>
      )}
    </>
  );
}

/** The month's "Sonstiges" from the Konten page shown in place (the investor window), with the change in balance. */
export function KontenMovementsPanel({ items, notes, otherCents }: { items: KontenNoteItem[]; notes: string; otherCents: number | null }) {
  const messages = useMessages();
  const format = useFormatter();
  const text = messages.admin.investorMonth;
  const net = otherCents || null;
  return (
    <div className="flex flex-col gap-4">
      {net !== null ? <div className="self-end text-right"><HeaderTotal label={text.kontenNetChange} amount={format.signedCurrency(net)} cents={net} /></div> : null}
      <KontenNoteAndItems items={items} notes={notes} />
    </div>
  );
}

/** The month's movements shown in place (the investor window): the booked total, then all of them with their tabs. */
export function StatementMovementsPanel({ movements, emptyText }: { movements: WindowMovement[]; emptyText: string }) {
  const messages = useMessages();
  const format = useFormatter();
  const text = messages.admin.investorMonth;
  if (movements.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;
  const sum = (list: WindowMovement[]) => list.reduce((total, movement) => total + movement.amountCents, 0);
  const booked = movements.filter((movement) => movement.booked);
  const open = movements.filter((movement) => movement.pending && !movement.booked);
  return (
    <div className="flex flex-col gap-4">
      <div className="self-end text-right">
        <HeaderTotal
          label={text.bookedTotal}
          amount={format.signedCurrency(sum(booked))}
          cents={sum(booked)}
          note={open.length > 0 ? `${text.pendingTotal}: ${format.signedCurrency(sum(open))}` : undefined}
        />
      </div>
      <StatementMovementsContent movements={movements} />
    </div>
  );
}
