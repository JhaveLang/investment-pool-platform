"use client";

import { buttonStyles } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Popup } from "@/components/ui/popup";
import { useMessages } from "@/i18n/client";
import { CreateInvestorForm } from "./create-investor-form";

/** "New investor" opens the form in a modal; saving opens the new investor's page. */
export function CreateInvestorButton({ initiallyOpen = false }: { initiallyOpen?: boolean }) {
  const messages = useMessages();
  const text = messages.admin.investorCreate;
  return (
    <Popup title={text.title} description={text.passwordHint} initiallyOpen={initiallyOpen}
      trigger={<><Icon name="plusCircle" className="size-4" />{messages.admin.newInvestor}</>} triggerClassName={buttonStyles()}>
      {() => <CreateInvestorForm />}
    </Popup>
  );
}
