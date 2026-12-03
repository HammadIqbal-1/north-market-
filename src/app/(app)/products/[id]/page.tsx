"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useParams } from "next/navigation";
import { ProductForm } from "@/components/products/product-form";
import { SyncBadge } from "@/components/sync/sync-badge";
import { db } from "@/db/local-db";
import { MOVEMENT_LABEL } from "@/features/inventory/labels";
import { useSession } from "@/features/auth/session";
import { formatDateTime } from "@/lib/format";

export default function ProductDetail() {
  const { id } = useParams<{ id: string }>();
  const { role } = useSession();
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

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{product.name}</h1>
        <p className="text-muted">{product.sku}</p>
      </div>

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
        <ProductForm product={product} readOnly={role !== "owner"} />
      </section>

      <section aria-labelledby="history">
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
      </section>
    </div>
  );
}
