"use client";

import { createContext, use, type ReactNode } from "react";
import { getFormatter, type Formatter } from "@/lib/format";
import { DEFAULT_LOCALE, type Locale } from "./config";
import type { Messages } from "./dictionaries";
import { de } from "./messages/de";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);
const MessagesContext = createContext<Messages>(de);

// Messages contain functions, so they can't cross the server/client boundary: client components read them
// from the browser bundle. German (the default, most visitors) is bundled; English is a separate chunk that
// only English pages download, so German visitors never load it.
let english: Promise<Messages> | undefined;
const loadEnglish = () => (english ??= import("./messages/en").then((module) => module.en));

/** The locale and its dictionary for client components; English pages wait for their chunk once. */
export function MessagesProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const messages = locale === "en" ? use(loadEnglish()) : de;
  return (
    <LocaleContext value={locale}>
      <MessagesContext value={messages}>{children}</MessagesContext>
    </LocaleContext>
  );
}

export function useMessages(): Messages {
  return use(MessagesContext);
}

export function useLocale(): Locale {
  return use(LocaleContext);
}

/** Number and date formatting in the active language, e.g. for live previews in forms. */
export function useFormatter(): Formatter {
  return getFormatter(use(LocaleContext));
}
