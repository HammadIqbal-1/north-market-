"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./button";

/** Native <dialog> confirmation for consequential steps (dispatch, receive, cancel). Bottom sheet on mobile. */
export function ConfirmDialog({ open, title, children, confirmLabel = "Confirm", tone = "primary", busy, error, onConfirm, onClose, other, wide }: {
  open: boolean; title: string; children: ReactNode; confirmLabel?: string; tone?: "primary" | "danger";
  busy?: boolean; error?: string; /** Leave out for a view-only dialog with just Close. */
  onConfirm?: () => void; onClose: () => void;
  /** A second answer besides confirming, e.g. Reject next to Approve. */
  other?: { label: string; onClick: () => void };
  /** For dialogs that show a document, such as a whole bill. */
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className={`mt-auto mb-0 max-h-[92dvh] overflow-y-auto w-full max-w-none rounded-t-2xl bg-background p-0 text-foreground backdrop:bg-scrim md:m-auto md:rounded-2xl ${wide ? "md:w-[36rem]" : "md:w-[28rem]"}`}>
      <div className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <h2 className="text-xl font-extrabold">{title}</h2>
        <div className="text-[15px]">{children}</div>
        {error && <p role="alert" className="text-sm font-medium text-maple">{error}</p>}
        <div className="sticky bottom-0 -mx-5 flex gap-3 bg-background px-5 py-2">
          {onConfirm && <Button type="button" variant={tone} size="lg" className="flex-1" disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>}
          {other && <Button type="button" variant="danger" size="lg" className="flex-1" disabled={busy} onClick={other.onClick}>{other.label}</Button>}
          <Button type="button" variant="secondary" size="lg" className="flex-1" onClick={onClose}>{other || !onConfirm ? "Close" : "Cancel"}</Button>
        </div>
      </div>
    </dialog>
  );
}
