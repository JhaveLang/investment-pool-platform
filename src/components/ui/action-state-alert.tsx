"use client";

import { useEffect } from "react";
import type { ActionState } from "@/lib/action-state";
import { Alert } from "./alert";
import { showToast } from "./toaster";

// Results already confirmed, so a remount (a form keyed on its result, React's dev double run) doesn't repeat it.
const confirmed = new WeakSet<ActionState>();

type FormAction = (previousState: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * Wraps a Server Action so its success shows as a toast as soon as the result arrives, even when that result removes
 * the component that ran it (e.g. a deleted row, whose own `ActionStateAlert` would be gone before it could show).
 */
export function withSuccessToast(action: FormAction): FormAction {
  return async (previousState, formData) => {
    const result = await action(previousState, formData);
    if (result.status === "success") {
      confirmed.add(result);
      showToast({ tone: "success", message: result.message });
    }
    return result;
  };
}

/**
 * The outcome of a Server Action: a success shows as a toast, an error stays here next to the form, where it can be
 * read while correcting the input. `success="inline"` keeps the confirmation in place, for a result screen that
 * would otherwise be empty.
 */
export function ActionStateAlert({ state, className, success = "toast" }: { state: ActionState; className?: string; success?: "toast" | "inline" }) {
  useEffect(() => {
    if (success !== "toast" || state.status !== "success" || confirmed.has(state)) return;
    confirmed.add(state);
    showToast({ tone: "success", message: state.message });
  }, [state, success]);

  if (state.status === "idle" || (state.status === "success" && success === "toast")) return null;
  return (
    <Alert tone={state.status} className={className}>
      {state.message}
    </Alert>
  );
}
