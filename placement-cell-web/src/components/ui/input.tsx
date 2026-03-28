import * as React from "react";
import { cn } from "@/lib/utils/cn";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => {
  return (
    <input
      ref={ref}
      className={cn(
        "h-11 w-full rounded-2xl border border-[var(--line)] bg-white/80 px-4 text-sm text-[var(--ink-1)] outline-none transition placeholder:text-[var(--ink-2)] focus:border-[var(--brand)] focus:bg-white",
        className,
      )}
      {...props}
    />
  );
});

Input.displayName = "Input";
