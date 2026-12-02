"use client";

import { useActionState, useState } from "react";
import { saveLegalPageAction, type LegalSaveState } from "@/actions/legal-pages";
import { ActionStateAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { labelStyles, TextAreaField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { LOCALES, type Locale } from "@/i18n/config";
import type { LegalPageSettings } from "@/server/db/schema";

export function LegalPageForm({ settings, templates }: { settings: LegalPageSettings; templates: Record<Locale, string> }) {
  const messages = useMessages();
  const text = messages.admin.website;
  const [bodies, setBodies] = useState({ de: settings.bodyDe, en: settings.bodyEn });
  const [status, setStatus] = useState(settings.visible ? "published" : "hidden");
  const initial: LegalSaveState = { status: "idle", revision: settings.revision };
  const [state, action, pending] = useActionState(saveLegalPageAction.bind(null, settings.page), initial);
  const statusId = `${settings.page}-status`;
  function edit(locale: Locale, value: string) {
    setBodies(current => ({ ...current, [locale]: value }));
  }
  return <form action={action} aria-label={messages.site[settings.page]} className="space-y-4">
    <ActionStateAlert state={state} />
    <fieldset disabled={pending} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {LOCALES.map(locale => (
          <div key={locale}>
            <TextAreaField id={`${settings.page}-${locale}`} name={locale === "de" ? "bodyDe" : "bodyEn"}
              label={text.languages[locale]} lang={locale} rows={8} value={bodies[locale]}
              onChange={event => edit(locale, event.target.value)} />
            {!bodies[locale] && <Button type="button" variant="ghost" size="sm" onClick={() => edit(locale, templates[locale])}>
              {text.useTemplate}
            </Button>}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <label htmlFor={statusId} className={labelStyles}>{text.visibility}</label>
          <Select id={statusId} name="status" value={status} onChange={event => setStatus(event.target.value)}>
            <option value="hidden">{text.hidden}</option>
            <option value="published">{text.published}</option>
          </Select>
        </div>
        <SubmitButton pendingLabel={text.saving}>{text.save}</SubmitButton>
      </div>
    </fieldset>
  </form>;
}
