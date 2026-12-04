import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export const inputClass =
  "mt-1.5 h-12 w-full rounded-lg border border-border bg-surface px-3.5 text-base dark:bg-background read-only:bg-sand/60 aria-[invalid=true]:border-maple";

/** Labelled input with an inline error tied to it for screen readers. */
export function TextField({ label, error, hint, className, ...input }: { label: string; error?: string; hint?: ReactNode } & ComponentProps<"input">) {
  const errId = `${input.name}-error`;
  return (
    <label className={cn("block text-sm font-medium", className)}>
      {label}
      <input className={inputClass} aria-invalid={!!error} aria-describedby={error ? errId : undefined} {...input} />
      {hint && !error && <span className="mt-1 block text-sm font-normal text-muted">{hint}</span>}
      {error && (
        <span id={errId} role="alert" className="mt-1 block text-sm font-normal text-maple">
          {error}
        </span>
      )}
    </label>
  );
}
