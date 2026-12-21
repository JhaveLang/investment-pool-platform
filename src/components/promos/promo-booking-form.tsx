"use client";

import { useActionState, useState } from "react";
import { bookPromoAction } from "@/actions/promos";
import { ActionStateAlert } from "@/components/ui/alert";
import { FormField } from "@/components/ui/form-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormatter, useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import { cn } from "@/lib/cn";
import { paymentLabel } from "@/lib/payment-rails";

type PromoBookingFormProps = {
  promoId: string; idempotencyKey: string; minCents: number; maxCents: number;
  /** The span a chosen start may fall in: after the 7-day processing, up to about 3 months ahead. */
  earliestStart: string; latestStart: string;
};

export function PromoBookingForm({ promoId, idempotencyKey, minCents, maxCents, earliestStart, latestStart }: PromoBookingFormProps) {
  const { admin: { promos: text }, paymentMethods } = useMessages();
  const format = useFormatter();
  const [state, action] = useActionState(bookPromoAction, idleActionState);
  const errors = fieldErrorsOf(state);
  const submitted = submittedValuesOf(state);
  const [start, setStart] = useState(submitted.start === "date" ? "date" : "processing");
  const options = [
    { value: "processing", label: text.startProcessing, hint: text.startProcessingHint },
    { value: "date", label: text.startCustom, hint: text.startCustomHint },
  ];
  return <form action={action} noValidate className="space-y-4">
    <ActionStateAlert state={state} />
    <input type="hidden" name="promoId" value={promoId} />
    <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
    <FormField name="amount" label={text.requestedAmount} inputMode="decimal" required min={format.decimal(minCents)} max={format.decimal(maxCents)} step="1" defaultValue={submitted.amount ?? format.decimal(minCents)} error={errors.amount} />
    <fieldset>
      <legend className="label-caps mb-2 block text-muted">{text.startLegend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(option => {
          const isSelected = start === option.value;
          return <label key={option.value} className={cn(
            "flex cursor-pointer flex-col gap-0.5 rounded-lg p-3 ring-1 transition-colors ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-400",
            isSelected ? "bg-accent-400 text-accent-ink ring-accent-400" : "bg-raised text-fg ring-transparent hover:bg-overlay",
          )}>
            <input type="radio" name="start" value={option.value} checked={isSelected} onChange={() => setStart(option.value)} className="sr-only" />
            <span className="font-display text-[15px] font-semibold">{option.label}</span>
            <span className={cn("text-xs", !isSelected && "text-subtle")}>{option.hint}</span>
          </label>;
        })}
      </div>
    </fieldset>
    {start === "date" && <FormField name="startOn" type="date" label={text.startDate} required min={earliestStart} max={latestStart}
      defaultValue={submitted.startOn ?? earliestStart} hint={text.startDateHint(format.calendarDate(earliestStart), format.calendarDate(latestStart))} error={errors.startOn} />}
    <p className="text-sm text-subtle">{paymentLabel(paymentMethods, "internal")} · {text.bookingTerms}</p>
    <SubmitButton pendingLabel={text.requestPending}>{text.requestBooking}</SubmitButton>
  </form>;
}
