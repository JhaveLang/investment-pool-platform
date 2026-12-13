import { buttonStyles } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Popup } from "@/components/ui/popup";
import { getI18n } from "@/i18n/server";
import { keepsPage } from "@/lib/keeps-page";

const ROUTE = "/api/admin/invitations/passwords";

/**
 * "Zugangsdaten herunterladen" with a choice of file: CSV for Excel or text in the owner's format. Plain GET forms, so
 * the browser downloads the file, the page stays and the popup closes.
 */
export async function CredentialsDownload() {
  const { messages } = await getI18n();
  const text = messages.invitations.passwordList;
  return (
    <Popup
      title={text.downloadTitle}
      description={text.downloadDescription}
      closeOnSubmit
      triggerClassName={buttonStyles({ variant: "secondary" })}
      trigger={
        <>
          <Icon name="download" className="size-4" />
          {text.downloadButton}
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {([["csv", text.downloadCsv], ["txt", text.downloadText]] as const).map(([format, label]) => (
          <form key={format} action={ROUTE} method="get" {...keepsPage}>
            <input type="hidden" name="format" value={format} />
            <button type="submit" className={buttonStyles({ className: "w-full" })}>
              <Icon name="download" className="size-4" />
              {label}
            </button>
          </form>
        ))}
      </div>
    </Popup>
  );
}
