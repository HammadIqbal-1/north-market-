"use client";

import { ArrowRight, Warehouse } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { InsufficientStockError, recordMovement } from "@/db/repositories/movements";
import { MOVEMENT_LABEL } from "@/features/inventory/labels";
import { movementFormSchema } from "@/lib/validation/movement";
import { cn } from "@/lib/utils";
import type { ProductRow } from "@/features/products/use-products";
import type { MovementType } from "@/types/inventory";

type Op = Extract<MovementType, "stock_in" | "stock_out" | "adjustment">;
export type { Op };
const OPS: Op[] = ["stock_in", "stock_out", "adjustment"];

interface Props {
  product: ProductRow | null;
  /** Which operation opens first. */
  initialOp?: Op;
  warehouse: { id: string; name: string };
  userId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Native <dialog>: modal, focus-trapped, Esc to close. Bottom sheet on mobile. */
export function StockDialog({ product, initialOp, warehouse, userId, onClose, onSaved }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (product && !d.open) d.showModal();
    if (!product && d.open) d.close();
  }, [product]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label="Record stock change"
      className="mt-auto mb-0 w-full max-w-none rounded-t-2xl bg-background p-0 text-foreground backdrop:bg-scrim md:m-auto md:w-[32rem] md:rounded-2xl"
    >
      {product && <Form key={`${product.id}-${initialOp}`} product={product} initialOp={initialOp ?? "stock_in"} warehouse={warehouse} userId={userId} onClose={onClose} onSaved={onSaved} />}
    </dialog>
  );
}

function Form({ product, initialOp, warehouse, userId, onClose, onSaved }: Omit<Props, "product" | "initialOp"> & { product: ProductRow; initialOp: Op }) {
  const [op, setOp] = useState<Op>(initialOp);
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Partial<Record<"quantity" | "reason" | "form", string>>>({});
  const [review, setReview] = useState<number | null>(null); // delta awaiting confirmation
  const [saving, setSaving] = useState(false);
  const current = product.inWarehouse;

  async function commit(delta: number) {
    setSaving(true);
    try {
      await recordMovement({ productId: product.id, warehouseId: warehouse.id, type: op, quantityDelta: delta, reason, userId });
      onSaved(`${MOVEMENT_LABEL[op]} saved on this device: ${product.name} ${delta > 0 ? "+" : ""}${delta}. It will sync when you're connected.`);
      onClose();
    } catch (err) {
      setReview(null);
      setErrors(err instanceof InsufficientStockError ? { quantity: err.message } : { form: "Couldn't save on this device. Try again." });
    } finally {
      setSaving(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = movementFormSchema.safeParse({ op, quantity, reason });
    if (!parsed.success) {
      const first = (k: string) => parsed.error.issues.find((i) => i.path[0] === k)?.message;
      return setErrors({ quantity: first("quantity"), reason: first("reason") });
    }
    const q = parsed.data.quantity;
    const delta = op === "stock_in" ? q : op === "stock_out" ? -q : q - current;
    if (delta === 0) return setErrors({ quantity: "That matches the current stock — nothing to adjust." });
    if (current + delta < 0) return setErrors({ quantity: `Only ${current} in stock in this warehouse.` });
    setErrors({});
    if (op === "adjustment") return setReview(delta); // consequential: confirm first
    void commit(delta);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <div>
        <h2 className="text-xl font-extrabold">{product.name}</h2>
        <p className="mt-1 flex items-center gap-1.5 text-sm font-medium">
          <Warehouse aria-hidden className="size-4 text-muted" />
          {warehouse.name} · {current} in stock
        </p>
      </div>

      {review === null ? (
        <>
          <fieldset>
            <legend className="sr-only">Operation</legend>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-sand p-1">
              {OPS.map((o) => (
                <label key={o} className={cn("flex h-10 cursor-pointer items-center justify-center rounded-md text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink", op === o ? "bg-ink text-sand" : "text-ink/70")}>
                  <input type="radio" name="op" value={o} checked={op === o} onChange={() => { setOp(o); setErrors({}); }} className="sr-only" />
                  {o === "adjustment" ? "Adjust" : MOVEMENT_LABEL[o]}
                </label>
              ))}
            </div>
          </fieldset>
          <TextField
            label={op === "adjustment" ? "Counted quantity" : "Quantity"}
            name="quantity" value={quantity} onChange={(e) => setQuantity(e.target.value)}
            inputMode="numeric" autoComplete="off" autoFocus error={errors.quantity}
            hint={op === "adjustment" ? "Enter what you counted on the shelf." : undefined}
          />
          <TextField
            label={op === "adjustment" ? "Reason" : "Reference (optional)"}
            name="reason" value={reason} onChange={(e) => setReason(e.target.value)} autoComplete="off" error={errors.reason}
          />
        </>
      ) : (
        <div className="rounded-lg border border-border bg-surface p-4" role="alert">
          <p className="font-semibold">Confirm adjustment in {warehouse.name}</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-extrabold tabular-nums">
            {current} <ArrowRight aria-label="to" className="size-5 text-muted" /> {current + review} <span className={review < 0 ? "text-maple" : "text-success"}>({review > 0 ? "+" : ""}{review})</span>
          </p>
          <p className="mt-1 text-sm text-muted">Reason: {reason}</p>
          <p className="mt-2 text-sm text-muted">Adjustments are recorded in the history and can&apos;t be edited later.</p>
        </div>
      )}

      {errors.form && <p role="alert" className="text-sm text-maple">{errors.form}</p>}

      <div className="flex gap-3">
        {review === null ? (
          <>
            <Button type="submit" size="lg" className="flex-1" disabled={saving}>{op === "adjustment" ? "Review adjustment" : MOVEMENT_LABEL[op]}</Button>
            <Button type="button" variant="secondary" size="lg" className="flex-1" onClick={onClose}>Cancel</Button>
          </>
        ) : (
          <>
            <Button type="button" size="lg" className="flex-1" disabled={saving} onClick={() => void commit(review)}>Confirm adjustment</Button>
            <Button type="button" variant="secondary" size="lg" className="flex-1" onClick={() => setReview(null)}>Back</Button>
          </>
        )}
      </div>
    </form>
  );
}
