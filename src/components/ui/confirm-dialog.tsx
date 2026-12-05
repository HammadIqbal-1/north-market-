"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./button";

/** Native <dialog> confirmation for consequential steps (dispatch, receive, cancel). Bottom sheet on mobile. */
export function ConfirmDialog({ open, title, children, confirmLabel, tone = "primary", busy, error, onConfirm, onClose }: {
  open: boolean; title: string; children: ReactNode; confirmLabel: string; tone?: "primary" | "danger";
  busy?: boolean; error?: string; onConfirm: () => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className="mt-auto mb-0 w-full max-w-none rounded-t-2xl bg-background p-0 text-foreground backdrop:bg-scrim md:m-auto md:w-[28rem] md:rounded-2xl">
      <div className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <h2 className="text-xl font-extrabold">{title}</h2>
        <div className="text-[15px]">{children}</div>
        {error && <p role="alert" className="text-sm font-medium text-maple">{error}</p>}
        <div className="flex gap-3">
          <Button type="button" variant={tone} size="lg" className="flex-1" disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>
          <Button type="button" variant="secondary" size="lg" className="flex-1" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </dialog>
  );
}
