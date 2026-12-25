"use client";

import { useActionState, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { withSuccessToast } from "@/components/ui/action-state-alert";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { inputStyles } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormatter, useLocale, useMessages } from "@/i18n/client";
import { idleActionState, type ActionState } from "@/lib/action-state";
import { cn } from "@/lib/cn";
import type { DepositChart } from "@/lib/crypto-value";
import { parseAmountToCents } from "@/lib/money";
import { CryptoPriceChart } from "./crypto-price-chart";

type ReviewAction = (previousState: ActionState, formData: FormData) => Promise<ActionState>;
type Decision = "approve" | "reject";

type ReviewActionsProps = {
  /** Server Actions with the record id already bound. */
  approveAction: ReviewAction;
  rejectAction: ReviewAction;
  approveLabel: string;
  rejectLabel: string;
  /** What is reviewed; sets the wording of the confirmation. */
  kind: "deposit" | "withdrawal";
  /** Investor, amount and reference, repeated in the confirmation so the admin checks the right request. */
  summary: string;
  /** Receipt date for reconciling deposits, limited to booking day … today. Only approving uses it. */
  receivedOn?: { defaultValue: string; min: string; max: string };
  /** Crypto deposits: the requested amount, prefilled in the confirmation's field for the euro amount that actually arrived. */
  receivedAmount?: { requestedCents: number };
  /** Crypto deposits: the coin's price chart, the confirmation's first column. */
  chart?: DepositChart | null;
};

/**
 * Approve / reject controls with an optional note, shared by deposits and withdrawals. Either button (and Enter in the
 * note) first asks for confirmation, since neither decision can be undone.
 */
export function ReviewActions({
  approveAction,
  rejectAction,
  approveLabel,
  rejectLabel,
  kind,
  summary,
  receivedOn,
  receivedAmount,
  chart,
}: ReviewActionsProps) {
  const messages = useMessages();
  const text = messages.admin.review;
  const format = useFormatter();
  const locale = useLocale();
  const requestedAmount = receivedAmount ? (receivedAmount.requestedCents / 100).toFixed(2).replace(".", locale === "de" ? "," : ".") : "";
  // The confirmation toasts as soon as the server answers: these buttons are gone once the request is decided.
  const toastingApprove = useMemo(() => withSuccessToast(approveAction), [approveAction]);
  const toastingReject = useMemo(() => withSuccessToast(rejectAction), [rejectAction]);
  const [approveState, approveFormAction] = useActionState(toastingApprove, idleActionState);
  const [rejectState, rejectFormAction] = useActionState(toastingReject, idleActionState);
  const failedState = [rejectState, approveState].find((state) => state.status === "error");

  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const submitterRef = useRef<HTMLElement | null>(null);
  const confirmedRef = useRef(false);
  const [asking, setAsking] = useState<{ decision: Decision; receivedOn: string; note: string; openedAt: number } | null>(null);

  const holdForConfirmation = (event: FormEvent<HTMLFormElement>) => {
    if (confirmedRef.current) {
      confirmedRef.current = false;
      return;
    }
    event.preventDefault();
    const form = event.currentTarget;
    // Enter in the note submits without a clicked button: treat it as approving, like the browser does.
    const submitter = (event.nativeEvent as SubmitEvent).submitter ?? form.querySelector<HTMLElement>("[data-decision=approve]");
    submitterRef.current = submitter;
    const data = new FormData(form);
    setAsking({
      decision: submitter?.dataset.decision === "reject" ? "reject" : "approve",
      receivedOn: String(data.get("receivedOn") ?? ""),
      note: String(data.get("note") ?? "").trim(),
      openedAt: Date.now(),
    });
    dialogRef.current?.showModal();
  };

  const confirm = () => {
    confirmedRef.current = true;
    dialogRef.current?.close();
    formRef.current?.requestSubmit(submitterRef.current);
  };

  const decision = asking?.decision ?? "approve";
  const key = `${kind}${decision === "approve" ? "Approve" : "Reject"}` as const;
  const effect = key === "depositApprove"
    ? text.confirmEffect.depositApprove(asking?.receivedOn ? format.calendarDate(asking.receivedOn) : "")
    : text.confirmEffect[key];

  return (
    <form ref={formRef} onSubmit={holdForConfirmation} className="flex min-w-60 flex-col gap-2">
      {receivedOn ? (
        <label className="label-caps text-muted">
          {text.receivedOnLabel}
          <input
            type="date"
            name="receivedOn"
            defaultValue={receivedOn.defaultValue}
            min={receivedOn.min}
            max={receivedOn.max}
            className={cn(inputStyles, "mt-1 py-1.5")}
          />
        </label>
      ) : null}
      <input
        name="note"
        maxLength={500}
        aria-label={text.noteLabel}
        placeholder={text.notePlaceholder}
        className={cn(inputStyles, "py-1.5")}
      />
      <div className="flex flex-wrap gap-2">
        <SubmitButton formAction={approveFormAction} data-decision="approve" size="sm" variant="approve" className="h-10 flex-1" pendingLabel={text.processing}>
          <Icon name="shieldCheck" className="size-4" />
          {approveLabel}
        </SubmitButton>
        <SubmitButton
          formAction={rejectFormAction}
          data-decision="reject"
          size="sm"
          variant="reject"
          className="h-10 flex-1"
          pendingLabel={text.processing}
        >
          <Icon name="close" className="size-4" />
          {rejectLabel}
        </SubmitButton>
      </div>
      {failedState?.status === "error" ? (
        <p role="alert" className="text-xs text-loss">
          {failedState.message}
        </p>
      ) : null}
      <ConfirmDialog
        dialogRef={dialogRef}
        title={text.confirmTitle[key]}
        confirmLabel={decision === "approve" ? approveLabel : rejectLabel}
        confirmVariant={decision === "approve" ? "approve" : "reject"}
        cancelLabel={messages.common.cancel}
        onConfirm={confirm}
        aside={decision === "approve" && chart && receivedAmount ? <CryptoPriceChart chart={chart} requestedCents={receivedAmount.requestedCents} /> : undefined}
      >
        <div className="flex items-center gap-3 rounded-xl bg-well px-3.5 py-3 ring-1 ring-inset ring-line">
          <span
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-lg bg-surface ring-1 ring-inset ring-line",
              decision === "approve" ? "text-gain" : "text-loss",
            )}
          >
            <Icon name={kind === "deposit" ? (receivedAmount ? "wallet" : "inbox") : "send"} className="size-4.5" />
          </span>
          <p className="min-w-0 font-medium text-fg">{summary}</p>
        </div>
        {decision === "approve" && receivedAmount ? (
          // Inside the form (the dialog is its child), so the amount is sent with the confirmation. Remounted per
          // opening, so it starts at the requested amount again.
          <ReceivedAmountField
            key={asking?.openedAt ?? 0}
            requestedCents={receivedAmount.requestedCents}
            defaultValue={requestedAmount}
            onEnter={confirm}
          />
        ) : null}
        <p className="mt-4 text-[13px] leading-relaxed">{effect}</p>
        {asking?.note ? (
          <div className="mt-3 border-l-2 border-accent-400/60 pl-3">
            <p className="label-caps text-subtle">{text.noteLabel}</p>
            <p className="mt-0.5 break-words text-fg">{asking.note}</p>
          </div>
        ) : null}
      </ConfirmDialog>
    </form>
  );
}

/**
 * The euro amount a crypto payment actually brought, prefilled with the request. Shows the requested amount and,
 * as you type, how far the entry is from it. Enter confirms instead of submitting the form unconfirmed.
 */
function ReceivedAmountField({ requestedCents, defaultValue, onEnter }: { requestedCents: number; defaultValue: string; onEnter: () => void }) {
  const text = useMessages().admin.review;
  const format = useFormatter();
  const locale = useLocale();
  const [value, setValue] = useState(defaultValue);
  const fieldId = useId();
  const enteredCents = parseAmountToCents(value, locale);
  const differenceCents = enteredCents === null ? null : enteredCents - requestedCents;

  return (
    <div className="mt-4">
      <label htmlFor={fieldId} className="label-caps text-muted">
        {text.receivedAmountLabel}
      </label>
      <div className="relative mt-1">
        <input
          id={fieldId}
          name="receivedAmount"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onFocus={(event) => event.target.select()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onEnter();
            }
          }}
          aria-invalid={enteredCents === null || undefined}
          className={cn(inputStyles, "amount py-1.5 pr-8")}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-sm text-subtle">€</span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs">
        <span className="text-subtle">{text.receivedAmountHint(format.currency(requestedCents))}</span>
        {differenceCents === null ? (
          <span className="font-medium text-loss">{text.receivedAmountInvalid}</span>
        ) : differenceCents === 0 ? (
          <span className="text-subtle">{text.receivedAmountSame}</span>
        ) : (
          <span className={cn("amount inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold",
            differenceCents > 0 ? "bg-gain/10 text-gain" : "bg-loss/10 text-loss")}>
            <Icon name={differenceCents > 0 ? "arrowUpRight" : "arrowDownLeft"} className="size-3.5" />
            {format.signedCurrency(differenceCents)}
          </span>
        )}
      </div>
    </div>
  );
}
