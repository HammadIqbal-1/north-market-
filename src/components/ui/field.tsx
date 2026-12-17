"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export const inputClass =
  "mt-1.5 h-12 w-full rounded-xl border border-border bg-surface px-3.5 text-base dark:bg-background read-only:bg-sand/60 aria-[invalid=true]:border-maple";

/** Labelled input with an inline error tied to it for screen readers. */
export function TextField({ label, error, hint, className, ...input }: { label: string; error?: string; hint?: ReactNode } & ComponentProps<"input">) {
  const errId = `${input.name}-error`;
  const [shown, setShown] = useState(false);
  const secret = input.type === "password";
  return (
    <label className={cn("block text-sm font-medium", className)}>
      {label}
      <span className="relative block">
        <input className={cn(inputClass, secret && "pr-12")} aria-invalid={!!error} aria-describedby={error ? errId : undefined} {...input} type={secret && shown ? "text" : input.type} />
        {secret && (
          <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown}
            className="absolute inset-y-0 right-0 mt-1.5 grid w-12 place-items-center text-muted hover:text-foreground">
            {shown ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
          </button>
        )}
      </span>
      {hint && !error && <span className="mt-1 block text-sm font-normal text-muted">{hint}</span>}
      {error && (
        <span id={errId} role="alert" className="mt-1 block text-sm font-normal text-maple">
          {error}
        </span>
      )}
    </label>
  );
}
