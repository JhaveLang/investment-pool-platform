"use client";

import { createNewsAction } from "@/actions/news";
import { buttonStyles } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Popup } from "@/components/ui/popup";
import { useMessages } from "@/i18n/client";
import { NewsForm } from "./news-form";

/** "New notice" opens the form in a modal; saving returns to the list with a confirmation. */
export function CreateNewsButton({ today, initiallyOpen = false }: { today: string; initiallyOpen?: boolean }) {
  const text = useMessages().admin.news;
  return (
    <Popup title={text.newTitle} description={text.formSubtitle} initiallyOpen={initiallyOpen} size="wide"
      trigger={<><Icon name="plusCircle" className="size-4" />{text.newEntry}</>} triggerClassName={buttonStyles()}>
      {() => <NewsForm action={createNewsAction} initial={{ publishedOn: today, textDe: "", visible: true }} submitLabel={text.create} />}
    </Popup>
  );
}
