"use client";

import { useId, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { useMessages } from "@/i18n/client";
import type { ReferralCandidate } from "@/server/queries/investor-options";

type LookupProps = {
  name: string;
  label: string;
  value: string;
  candidates: ReferralCandidate[];
  onChange: (value: string) => void;
  onSelect: (code: string) => void;
  required?: boolean;
  hint?: string;
};

export function ReferralLookup({ name, label, value, candidates, onChange, onSelect, required, hint }: LookupProps) {
  const text = useMessages().investorOptions;
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const query = value.trim().toLowerCase();
  const expanded = open && query.length > 0;
  const matches = expanded ? candidates
    .filter(({ code, name }) => code.toLowerCase().includes(query) || name.toLowerCase().includes(query))
    .sort((first, second) => Number(second.code.toLowerCase().startsWith(query)) - Number(first.code.toLowerCase().startsWith(query)))
    .slice(0, 8) : [];

  function select(code: string) {
    onSelect(code);
    setOpen(false);
    setActive(-1);
  }

  return (
    <div className="relative">
      <FormField
        name={name} label={label} hint={hint} required={required}
        role="combobox" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && matches[active] ? `${listId}-${active}` : undefined}
        value={value} autoComplete="off" placeholder={text.searchInvestor}
        onChange={event => {
          onChange(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => { setOpen(false); setActive(-1); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && expanded) {
            event.preventDefault();
            setOpen(false);
            setActive(-1);
          } else if (query && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            setOpen(true);
            setActive(event.key === "ArrowDown" ? Math.min(active + 1, Math.max(0, matches.length - 1)) : Math.max(0, active - 1));
          } else if (event.key === "Enter" && expanded) {
            event.preventDefault();
            const choice = matches[active] ?? matches.find(candidate => candidate.code.toLowerCase() === query)
              ?? (matches.length === 1 ? matches[0] : undefined);
            if (choice) select(choice.code);
            else if (matches.length) setActive(0);
          }
        }}
      />
      {expanded && (
        <div className="absolute z-20 mt-1 w-full rounded-lg border border-line-strong bg-surface p-1 shadow-lg">
          <ul id={listId} role="listbox" aria-label={label}>
            {matches.map((candidate, index) => (
              <li key={candidate.code} role="option" id={`${listId}-${index}`} aria-selected={active === index}
                className="flex cursor-pointer items-baseline gap-2 rounded px-3 py-2 text-sm hover:bg-overlay aria-selected:bg-overlay"
                onMouseDown={event => event.preventDefault()} onClick={() => select(candidate.code)}>
                <span className="font-semibold text-fg">{candidate.code}</span>
                <span className="truncate text-muted">{candidate.name}</span>
              </li>
            ))}
          </ul>
          {!matches.length && <p role="status" className="px-3 py-2 text-sm text-muted">{text.noMatches}</p>}
        </div>
      )}
    </div>
  );
}
