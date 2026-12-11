"use client";

import { useActionState, useRef, useState } from "react";
import { ActionStateAlert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField, inputStyles, labelStyles } from "@/components/ui/form-field";
import Link from "@/components/ui/navigation-link";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf, type ActionState } from "@/lib/action-state";
import { cn } from "@/lib/cn";
import { MAX_TEMPLATE_NAME_LENGTH, MAX_TEMPLATE_SUBJECT_LENGTH, TEMPLATE_PLACEHOLDERS } from "@/lib/email-template";
import { TemplatePreview } from "./template-preview";

type EmailTemplateFormProps = {
  /** Create action, or the update action with the template id already bound. */
  action: (previousState: ActionState, formData: FormData) => Promise<ActionState>;
  /** `version` when editing: the save is refused if someone else saved in between. */
  initial: { name: string; subject: string; body: string; version?: number };
  submitLabel: string;
  cancelHref: string;
};

/** Name, subject and text of a template, with buttons for the placeholders and a live preview beside it. */
export function EmailTemplateForm({ action, initial, submitLabel, cancelHref }: EmailTemplateFormProps) {
  const messages = useMessages();
  const text = messages.emailTemplates;
  const [state, formAction] = useActionState(action, idleActionState);
  const fieldErrors = fieldErrorsOf(state);
  const submitted = submittedValuesOf(state);
  const failed = state.status === "error" && state.values !== undefined;
  // Subject and text drive the preview, so they are held here (and survive a failed save as typed).
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  /** Puts a placeholder where the cursor is (or over the selection) and keeps typing there. */
  function insert(token: string) {
    const area = bodyRef.current;
    const start = area?.selectionStart ?? body.length;
    const end = area?.selectionEnd ?? body.length;
    setBody(body.slice(0, start) + token + body.slice(end));
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <form action={formAction} noValidate className="grid items-start gap-6 xl:grid-cols-2">
      {initial.version === undefined ? null : <input type="hidden" name="version" value={initial.version} />}
      <Card className="min-w-0 space-y-5 p-5">
        <ActionStateAlert state={state} />
        <FormField
          name="name"
          label={text.fieldName}
          hint={text.fieldNameHint}
          required
          maxLength={MAX_TEMPLATE_NAME_LENGTH}
          defaultValue={failed ? submitted.name : initial.name}
          error={fieldErrors.name}
        />
        <FormField
          name="subject"
          label={text.fieldSubject}
          required
          maxLength={MAX_TEMPLATE_SUBJECT_LENGTH}
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          error={fieldErrors.subject}
        />
        <div>
          <label htmlFor="template-body" className={labelStyles}>{text.fieldBody}</label>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-xs text-subtle">{text.insert}:</span>
            {Object.values(TEMPLATE_PLACEHOLDERS).map((token) => (
              <button
                key={token}
                type="button"
                onClick={() => insert(token)}
                title={text.placeholders[token]}
                className="inline-flex cursor-pointer items-baseline gap-1.5 rounded-lg border border-accent-400/30 bg-accent-400/8 px-2.5 py-1.5 text-sm transition-colors hover:border-accent-400 hover:bg-accent-400/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                <span className="font-mono font-semibold text-accent-400">{token}</span>
                <span className="text-xs text-muted">{text.placeholders[token]}</span>
              </button>
            ))}
          </div>
          <textarea
            ref={bodyRef}
            id="template-body"
            name="body"
            required
            rows={26}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            aria-invalid={fieldErrors.body ? true : undefined}
            aria-describedby="template-body-description"
            className={cn(inputStyles, "min-h-96 resize-y font-mono text-[13px] leading-relaxed")}
          />
          <p id="template-body-description" className={cn("mt-1.5 text-[13px]", fieldErrors.body ? "text-loss" : "text-subtle")}>
            {fieldErrors.body ?? `${text.fieldBodyHint} ${text.required}`}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Link href={cancelHref} className={buttonStyles({ variant: "secondary" })}>{text.cancel}</Link>
          <SubmitButton pendingLabel={text.savePending}>{submitLabel}</SubmitButton>
        </div>
      </Card>
      <Card className="min-w-0 p-5 xl:sticky xl:top-24">
        <h2 className="font-display text-base font-semibold text-fg">{text.preview}</h2>
        <p className="mt-1 text-xs text-subtle">{text.previewNote}</p>
        <TemplatePreview className="mt-3" subject={subject} body={body} subjectLabel={text.subjectLabel} />
      </Card>
    </form>
  );
}
