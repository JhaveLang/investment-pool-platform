"use client";

import { useActionState, useState } from "react";
import { transferAction } from "@/actions/transfers";
import { ActionStateAlert, Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormatter, useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState } from "@/lib/action-state";
import { Breakdown } from "./breakdown";

export function TransferForm() {
  const [draft, setDraft] = useState({ version: 0, recipient: "", amount: "" });
  return <TransferSteps key={draft.version} initial={draft} restart={(recipient, amount) =>
    setDraft(previous => ({ version: previous.version + 1, recipient, amount }))} />;
}

function TransferSteps({ initial, restart }: {
  initial: { recipient: string; amount: string };
  restart: (recipient: string, amount: string) => void;
}) {
  const [state, action, pending] = useActionState(transferAction, idleActionState);
  const [recipient, setRecipient] = useState(initial.recipient);
  const [amount, setAmount] = useState(initial.amount);
  const { transfers: text, investorOptions: options } = useMessages();
  const format = useFormatter();

  if (state.status === "success") {
    return <div className="flex flex-col gap-4">
      {/* The confirmation is this screen's content, so it stays here rather than in a toast. */}
      <ActionStateAlert state={state} success="inline" />
      <Button variant="ghost" onClick={() => restart("", "")}>{text.another}</Button>
    </div>;
  }
  if (state.status === "review") {
    const review = state.review;
    return (
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="intent" value="confirm" />
        <input type="hidden" name="reviewId" value={review.reviewId} />
        <Breakdown rows={[
          { label: options.recipient, value: review.recipientCode },
          { label: text.name, value: review.maskedName },
          { label: text.amount, value: format.currency(review.amountCents) },
          { label: text.remaining, value: format.currency(review.remainingCents), emphasis: true },
        ]} />
        <p className="text-sm text-muted">{text.final}</p>
        <Alert tone={review.canEmailBoth ? "info" : "warning"}>{review.canEmailBoth ? text.receipts : text.missingEmail}</Alert>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" disabled={pending} onClick={() => restart(review.recipientCode, format.decimal(review.amountCents))}>
            {text.edit}
          </Button>
          <SubmitButton pendingLabel={text.booking}>{options.book}</SubmitButton>
        </div>
      </form>
    );
  }
  const errors = fieldErrorsOf(state);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="intent" value="review" />
      <ActionStateAlert state={state} />
      <FormField name="recipient" label={options.recipient} value={recipient} autoCapitalize="characters"
        spellCheck={false} autoComplete="off" maxLength={20} required error={errors.recipient}
        onChange={event => setRecipient(event.target.value)} />
      <FormField name="amount" label={text.amount} value={amount} inputMode="decimal" required
        error={errors.amount} onChange={event => setAmount(event.target.value)} />
      <SubmitButton pendingLabel={text.reviewing}>{text.review}</SubmitButton>
    </form>
  );
}
