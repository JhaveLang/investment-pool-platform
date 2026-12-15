"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import Link from "@/components/ui/navigation-link";
import { popupMotionStyles } from "@/components/ui/popup";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { INVESTOR_WINDOW_PARAMS, type InvestorWindowTab } from "@/lib/investor-window";

/** Each tab's icon, beside its name. */
const TAB_ICONS: Record<InvestorWindowTab, IconName> = {
  zugang: "lock",
  sonstiges: "swap",
  partner: "users",
  konto: "wallet",
  profil: "pencil",
};

type ModalTab = {
  key: InvestorWindowTab;
  label: string;
  content: ReactNode;
  /** Mount the content only while the tab is shown (the password panel), instead of keeping it once opened. */
  onlyWhileShown?: boolean;
};

/**
 * The investor window on the investor list: almost the whole screen, the investor's name on top and five tabs.
 * The list's address holds it (`?investor=…&tab=…`), so a refresh or a shared link reopens it. Only the × closes it
 * (not Esc or a click beside it, so work in a tab is never lost by accident) and returns to the list with its filters.
 * Switching tabs happens in place and only updates the address.
 */
export function InvestorModal({ title, code, badge, subtitle, tabs, initialTab, closeHref, fullPageHrefs }: {
  title: string;
  code: string;
  badge?: ReactNode;
  subtitle: string;
  tabs: ModalTab[];
  initialTab: InvestorWindowTab;
  closeHref: string;
  /** The investor's own page and edit page, for work that needs the whole screen (Profil leads to the edit page). */
  fullPageHrefs: { view: string; edit: string };
}) {
  const messages = useMessages();
  const text = messages.admin.investorModal;
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Set by the × just before it closes the window: any other close (a repeated Esc the browser forces) reopens it.
  const closingRef = useRef(false);
  const [active, setActive] = useState(initialTab);
  const [opened, setOpened] = useState<ReadonlySet<InvestorWindowTab>>(() => new Set([initialTab]));
  // A link inside the window (e.g. the ledger's next page) can name another tab: follow it.
  const [shownInitial, setShownInitial] = useState(initialTab);
  if (shownInitial !== initialTab) {
    setShownInitial(initialTab);
    setActive(initialTab);
    setOpened((previous) => new Set(previous).add(initialTab));
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
  }, []);

  const select = (key: InvestorWindowTab) => {
    setActive(key);
    setOpened((previous) => new Set(previous).add(key));
    const url = new URL(window.location.href);
    url.searchParams.set(INVESTOR_WINDOW_PARAMS.tab, key);
    window.history.replaceState(window.history.state, "", url);
  };

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-labelledby="investor-window-title"
      // Esc does nothing here. React passes the events of a window opened inside this one (the CSV export, a
      // confirmation) up to here too, and those keep closing with Esc: only this dialog's own events count.
      onCancel={(event) => { if (event.target === event.currentTarget) event.preventDefault(); }}
      onClose={(event) => {
        if (event.target !== event.currentTarget) return;
        if (!closingRef.current) {
          event.currentTarget.showModal();
          return;
        }
        router.replace(closeHref, { scroll: false });
      }}
      className={cn(
        "m-auto overflow-hidden border border-line bg-surface p-0 text-left text-fg outline-none open:flex open:flex-col",
        "h-[min(54rem,calc(100dvh-6rem))] max-h-none w-[min(78rem,calc(100vw-6rem))] max-w-none rounded-[1.25rem]",
        "max-sm:h-dvh max-sm:w-screen max-sm:rounded-none",
        "shadow-[0_32px_72px_-18px_rgba(53,12,68,0.38),0_2px_6px_rgba(53,12,68,0.06)] backdrop:backdrop-blur-[3px]",
        popupMotionStyles,
      )}
    >
      <header className="shrink-0 border-b border-line bg-raised px-5 pt-5 sm:px-8 sm:pt-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="investor-window-title" className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-2xl leading-tight font-bold tracking-tight text-accent-300 sm:text-[1.75rem]">{title}</span>
              <span className="reference text-sm text-muted">{code}</span>
              {badge}
            </h2>
            <p className="mt-1 text-sm break-words text-muted">
              {subtitle}
              <Link href={active === "profil" ? fullPageHrefs.edit : fullPageHrefs.view} prefetch={false} className="ml-3 inline-flex items-center gap-1 font-medium whitespace-nowrap text-accent-400 hover:underline">
                {text.fullPage}
                <Icon name="arrowUpRight" className="size-3.5" />
              </Link>
            </p>
          </div>
          <button
            type="button"
            aria-label={text.close}
            onClick={() => {
              closingRef.current = true;
              dialogRef.current?.close();
            }}
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface text-muted transition-colors hover:border-accent-400 hover:bg-accent-400 hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
        {/* Tabs scroll sideways on a phone. */}
        <div role="tablist" aria-label={text.tabsLabel} className="-mb-px mt-4 flex gap-1 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`investor-tab-${tab.key}`}
              aria-selected={active === tab.key}
              aria-controls={`investor-panel-${tab.key}`}
              onClick={() => select(tab.key)}
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3.5 pt-1.5 pb-3 text-sm font-semibold whitespace-nowrap transition-colors",
                "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400",
                active === tab.key ? "border-accent-400 text-accent-300" : "border-transparent text-muted hover:border-line-strong hover:text-fg",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-7 place-items-center rounded-lg transition-colors",
                  active === tab.key ? "bg-accent-400 text-accent-ink" : "bg-surface text-muted ring-1 ring-line",
                )}
              >
                <Icon name={TAB_ICONS[tab.key]} className="size-4" />
              </span>
              {tab.label}
            </button>
          ))}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-canvas px-4 py-5 sm:px-8 sm:py-7">
        {tabs.map((tab) => {
          const shown = active === tab.key;
          const mounted = tab.onlyWhileShown ? shown : opened.has(tab.key);
          return (
            <section
              key={tab.key}
              role="tabpanel"
              id={`investor-panel-${tab.key}`}
              aria-labelledby={`investor-tab-${tab.key}`}
              hidden={!shown}
            >
              {mounted ? tab.content : null}
            </section>
          );
        })}
      </div>
    </dialog>
  );
}
