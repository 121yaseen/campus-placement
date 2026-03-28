"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/utils/cn";

type FormSubmitPlainButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  pendingLabel?: string;
  children: ReactNode;
};

export function FormSubmitPlainButton({
  pendingLabel = "Working...",
  children,
  className,
  disabled,
  ...props
}: FormSubmitPlainButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending}
      className={cn(
        "transition disabled:pointer-events-none disabled:opacity-70",
        className,
      )}
      {...props}
    >
      {pending ? (
        <span className="flex items-center justify-center gap-3">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          <span>{pendingLabel}</span>
        </span>
      ) : (
        children
      )}
    </button>
  );
}
