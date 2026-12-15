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
  disabled?: boolean;
};

export function BillingActionForm({
  action,
  children,
  className,
  submitLabel,
  pendingLabel = "Saving…",
  buttonClassName,
  buttonContainerClassName,
  disabled = false,
}: BillingActionFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className={className}>
      {children}
      {/* A fieldset disables the submit button natively while a precondition is unmet. */}
      <fieldset disabled={disabled} className={buttonContainerClassName}>
        <button
          type="submit"
          disabled={pending}
          aria-disabled={pending || disabled}
          className={buttonClassName}
        >
          {pending ? pendingLabel : submitLabel}
        </button>
      </fieldset>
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
