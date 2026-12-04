"use client";

import { useActionState, type ReactNode } from "react";
import type { FormAction, FormState } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const initial: FormState = {};

export function ActionForm({
  action,
  children,
  label,
  secondary,
  className,
}: {
  action: FormAction;
  children?: ReactNode;
  label: string;
  secondary?: boolean;
  className?: string;
}) {
  const [state, dispatch, pending] = useActionState(action, initial);

  return (
    <form action={dispatch} className={cn("space-y-4", className)}>
      {children}
      <button
        type="submit"
        className={secondary ? "secondary-button" : "primary-button"}
        disabled={pending}
      >
        {pending ? messages.common.working : label}
      </button>
      {state.error && (
        <p
          role="alert"
          className="rounded-lg bg-warning-surface px-3 py-2 text-sm text-warning"
        >
          {state.error}
        </p>
      )}
      {state.message && (
        <p
          role="status"
          className="rounded-lg bg-success-surface px-3 py-2 text-sm text-success"
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
