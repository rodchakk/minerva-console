"use client";

import { useActionState } from "react";
import type { ReactNode } from "react";
import type {
  BillingConsoleAction,
  BillingConsoleActionState,
} from "@/features/entry/billing/actions";

const initialState: BillingConsoleActionState = {
  ok: null,
  message: "",
};

type BillingActionFormProps = {
  action: BillingConsoleAction;
  children?: ReactNode;
  className?: string;
  submitLabel: string;
  pendingLabel?: string;
  buttonClassName: string;
  buttonContainerClassName?: string;
};

export function BillingActionForm({
  action,
  children,
  className,
  submitLabel,
  pendingLabel = "Saving…",
  buttonClassName,
  buttonContainerClassName,
}: BillingActionFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className={className}>
      {children}
      <div className={buttonContainerClassName}>
        <button
          type="submit"
          disabled={pending}
          aria-disabled={pending}
          className={buttonClassName}
        >
          {pending ? pendingLabel : submitLabel}
        </button>
      </div>
      {state.message ? (
        <p
          role="status"
          aria-live="polite"
          className={`text-sm ${
            state.ok
              ? "text-emerald-200"
              : "text-amber-200"
          }`}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
