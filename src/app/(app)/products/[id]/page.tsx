"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useParams } from "next/navigation";
import { ProductThumb } from "@/components/products/product-thumb";
import { ProductForm } from "@/components/products/product-form";
import { SyncBadge } from "@/components/sync/sync-badge";
import { db } from "@/db/local-db";
import { MOVEMENT_LABEL } from "@/features/inventory/labels";
import { useCan } from "@/features/auth/session";
import { formatDateTime, formatMoney, formatTotal } from "@/lib/format";

export default function ProductDetail() {
  const { id } = useParams<{ id: string }>();
  const seeCost = useCan("cost");
  const canEdit = useCan("stock");
  const data = useLiveQuery(async () => {
    const [product, warehouses, stock, movements] = await Promise.all([
      db.products.get(id),
      db.warehouses.toArray(),
      db.stock.where("[productId+warehouseId]").between([id, ""], [id, "￿"]).toArray(),
      db.movements.where("productId").equals(id).reverse().sortBy("clientCreatedAt"),
    ]);
    return { product, warehouses, stock, movements: movements.slice(0, 20) };
  }, [id]);

  if (!data) return <p className="text-muted">Loading…</p>;
  if (!data.product) return <p className="text-muted">This product isn&apos;t on this device. Go back to Products and pick another.</p>;
  const { product, warehouses, stock, movements } = data;
  const total = stock.reduce((n, s) => n + s.quantity, 0);
  const margin = product.sellingPrice > 0 ? Math.round(((product.sellingPrice - product.purchasePrice) / product.sellingPrice) * 100) : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center gap-4">
        <ProductThumb product={product} className="size-20 text-2xl md:size-28 md:text-3xl" />
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight">{product.name}</h1>
          <p className="text-muted">{product.sku} · {product.category}{product.active ? "" : " · Inactive"}</p>
        </div>
      </div>

      <dl className={`grid grid-cols-2 gap-3 ${seeCost ? "md:grid-cols-4" : "md:grid-cols-2"}`}>
        {(seeCost ? [
          ["In stock", String(total), total <= product.reorderLevel ? `Low: restock at ${product.reorderLevel}` : "All warehouses"],
          ["Cost each", formatMoney(product.purchasePrice), "Purchase cost"],
          ["Sells for", formatMoney(product.sellingPrice), `${margin}% margin`],
          ["Stock value", formatTotal(total * product.purchasePrice), `${formatTotal(total * product.sellingPrice)} at retail`],
        ] : [
          ["In stock", String(total), total <= product.reorderLevel ? "Running low" : "All warehouses"],
          ["Sells for", formatMoney(product.sellingPrice), "Selling price"],
        ]).map(([k, v, note]) => (
          <div key={k} className="rounded-lg border border-border bg-surface p-4">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="mt-0.5 truncate text-2xl font-extrabold tabular-nums">{v}</dd>
            <dd className={`mt-0.5 text-sm ${k === "In stock" && total <= product.reorderLevel ? "font-medium text-maple" : "text-muted"}`}>{note}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="stock">
        <h2 id="stock" className="pb-2 text-lg font-bold">Stock by warehouse</h2>
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {warehouses.map((w) => (
            <li key={w.id} className="flex items-center justify-between p-4">
              <span className="font-medium">{w.name}</span>
              <span className="text-xl font-extrabold tabular-nums">{stock.find((s) => s.warehouseId === w.id)?.quantity ?? 0}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="details">
        <h2 id="details" className="pb-2 text-lg font-bold">Details</h2>
        <ProductForm product={product} readOnly={!canEdit} hideCost={!seeCost} />
      </section>

      {canEdit && <section aria-labelledby="history">
        <h2 id="history" className="pb-2 text-lg font-bold">Movement history</h2>
        {movements.length === 0 ? (
          <p className="text-muted">No stock movements yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {movements.map((m) => (
              <li key={m.transactionId} className="flex items-center justify-between gap-3 p-4">
                <span>
                  <span className="block font-medium">{MOVEMENT_LABEL[m.type]} · {warehouses.find((w) => w.id === m.warehouseId)?.name}</span>
                  <span className="block text-sm text-muted">{formatDateTime(m.clientCreatedAt)}</span>
                </span>
                <span className="text-right">
                  <span className="block text-lg font-extrabold tabular-nums">{m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}</span>
                  <SyncBadge state={m.sync} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>}
    </div>
  );
}
