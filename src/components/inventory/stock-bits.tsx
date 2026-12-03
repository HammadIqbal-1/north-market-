import { Button } from "@/components/ui/button";
import type { Op } from "@/components/inventory/stock-dialog";
import type { ProductRow } from "@/features/products/use-products";
import { cn } from "@/lib/utils";

export const ACTIONS: { op: Op; label: string }[] = [
  { op: "stock_in", label: "In" },
  { op: "stock_out", label: "Out" },
  { op: "adjustment", label: "Adjust" },
];

/** Status is always words, never colour alone. */
export function StockStatus({ p }: { p: ProductRow }) {
  const [text, tone] = p.inWarehouse === 0 ? ["Out here", "bg-terracotta/15 text-terracotta"] : p.total <= p.reorderLevel ? ["Low stock", "bg-maple/12 text-maple"] : ["In stock", "bg-success/12 text-success"];
  return <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", tone)}>{text}</span>;
}

export function StockActions({ p, disabled, onOpen, className, size }: { p: ProductRow; disabled: boolean; onOpen: (p: ProductRow, op: Op) => void; className?: string; size?: "sm" | "md" }) {
  return (
    <div className={cn("flex gap-1.5", className)}>
      {ACTIONS.map(({ op, label }) => (
        <Button key={op} size={size} variant="secondary" disabled={disabled} aria-label={`${label}: ${p.name}`} onClick={() => onOpen(p, op)} className="flex-1 md:flex-none">{label}</Button>
      ))}
    </div>
  );
}
