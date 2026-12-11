"use client";

import { useActionState, useMemo } from "react";
import { withSuccessToast } from "@/components/ui/action-state-alert";
import { buttonStyles } from "@/components/ui/button";
import { ConfirmDialog, useConfirmation } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import Link from "@/components/ui/navigation-link";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { idleActionState, type ActionState } from "@/lib/action-state";
import { EMAIL_TEMPLATES_PATH } from "@/lib/email-template";

type BoundAction = (previousState: ActionState, formData: FormData) => Promise<ActionState>;

type EmailTemplateActionsProps = {
  templateId: string;
  name: string;
  active: boolean;
  /** Where "Test an mich" goes; null if the admin's account has no address. */
  adminEmail: string | null;
  /** Server Actions with the template id already bound. */
  testAction: BoundAction;
  duplicateAction: BoundAction;
  activateAction: BoundAction;
  deleteAction: BoundAction;
};

/**
 * Edit, test, duplicate, set active and delete for one template. Sending a test, setting active and deleting ask
 * first; the active template can't be deleted. Successes show as toasts, errors here.
 */
export function EmailTemplateActions({ templateId, name, active, adminEmail, testAction, duplicateAction, activateAction, deleteAction }: EmailTemplateActionsProps) {
  const text = useMessages().emailTemplates;
  // Successes toast as soon as the server answers: a deleted template's buttons are gone by the time React re-renders.
  const toastingTest = useMemo(() => withSuccessToast(testAction), [testAction]);
  const toastingDuplicate = useMemo(() => withSuccessToast(duplicateAction), [duplicateAction]);
  const toastingActivate = useMemo(() => withSuccessToast(activateAction), [activateAction]);
  const toastingDelete = useMemo(() => withSuccessToast(deleteAction), [deleteAction]);
  const [testState, testFormAction] = useActionState(toastingTest, idleActionState);
  const [duplicateState, duplicateFormAction] = useActionState(toastingDuplicate, idleActionState);
  const [activateState, activateFormAction] = useActionState(toastingActivate, idleActionState);
  const [deleteState, deleteFormAction] = useActionState(toastingDelete, idleActionState);
  const { formRef: testFormRef, dialogRef: testDialogRef, onSubmit: holdTest, confirm: confirmTest } = useConfirmation(true);
  const { formRef: activateFormRef, dialogRef: activateDialogRef, onSubmit: holdActivate, confirm: confirmActivate } = useConfirmation(true);
  const { formRef: deleteFormRef, dialogRef: deleteDialogRef, onSubmit: holdDelete, confirm: confirmDelete } = useConfirmation(true);
  const states = [testState, duplicateState, activateState, deleteState];
  const failure = states.find((state) => state.status === "error");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Link prefetch={false} href={`${EMAIL_TEMPLATES_PATH}/${templateId}`} className={buttonStyles({ variant: "secondary", size: "sm" })}>
          <Icon name="pencil" className="size-3.5" />
          {text.edit}
        </Link>
        <form ref={testFormRef} action={testFormAction} onSubmit={holdTest}>
          <SubmitButton size="sm" variant="secondary" pendingLabel={text.pending} disabled={!adminEmail}>
            <Icon name="send" className="size-3.5" />
            {text.sendTest}
          </SubmitButton>
          <ConfirmDialog dialogRef={testDialogRef} title={text.confirmTestTitle} confirmLabel={text.sendTest} cancelLabel={text.cancel} confirmVariant="primary" onConfirm={confirmTest}>
            <p>{text.confirmTestBody(adminEmail ?? "")}</p>
          </ConfirmDialog>
        </form>
        <form action={duplicateFormAction}>
          <SubmitButton size="sm" variant="secondary" pendingLabel={text.pending}>
            <Icon name="copy" className="size-3.5" />
            {text.duplicate}
          </SubmitButton>
        </form>
        {active ? null : (
          <>
            <form ref={activateFormRef} action={activateFormAction} onSubmit={holdActivate}>
              <SubmitButton size="sm" variant="approve" pendingLabel={text.pending}>
                <Icon name="check" className="size-3.5" />
                {text.activate}
              </SubmitButton>
              <ConfirmDialog dialogRef={activateDialogRef} title={text.confirmActivateTitle} confirmLabel={text.activate} cancelLabel={text.cancel} confirmVariant="approve" onConfirm={confirmActivate}>
                <p>{text.confirmActivateBody(name)}</p>
              </ConfirmDialog>
            </form>
            <form ref={deleteFormRef} action={deleteFormAction} onSubmit={holdDelete}>
              <SubmitButton size="sm" variant="danger" pendingLabel={text.pending}>
                {text.delete}
              </SubmitButton>
              <ConfirmDialog dialogRef={deleteDialogRef} title={text.confirmDeleteTitle} confirmLabel={text.delete} cancelLabel={text.cancel} onConfirm={confirmDelete}>
                <p>{text.confirmDeleteBody(name)}</p>
              </ConfirmDialog>
            </form>
          </>
        )}
      </div>
      {/* An error stays here, next to the button that caused it. */}
      {failure?.status === "error" ? <p role="alert" className="text-xs text-loss">{failure.message}</p> : null}
    </div>
  );
}
