"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { SyncBadge } from "@/components/sync/sync-badge";
import { db } from "@/db/local-db";
import { MOVEMENT_LABEL } from "@/features/inventory/labels";
import { formatDateTime } from "@/lib/format";

export function RecentMovements({ warehouseId, limit = 8 }: { warehouseId?: string; limit?: number }) {
  const rows = useLiveQuery(async () => {
    const all = await db.movements.orderBy("clientCreatedAt").reverse().toArray();
    const [products, warehouses] = await Promise.all([db.products.toArray(), db.warehouses.toArray()]);
    return all
      .filter((m) => !warehouseId || m.warehouseId === warehouseId)
      .slice(0, limit)
      .map((m) => ({ m, product: products.find((p) => p.id === m.productId)?.name ?? "Unknown product", warehouse: warehouses.find((w) => w.id === m.warehouseId)?.name }));
  }, [warehouseId, limit]);

  if (!rows) return null;
  if (rows.length === 0)
    return <p className="text-muted">Nothing recorded yet. Stock in, stock out and adjustments will appear here, marked saved on this device or synced.</p>;
  return (
    <ul className="divide-y divide-border">
      {rows.map(({ m, product, warehouse }) => (
        <li key={m.transactionId} className="flex items-center justify-between gap-3 py-3">
          <span className="min-w-0">
            <span className="block truncate font-medium">{product}</span>
            <span className="block text-sm text-muted">{MOVEMENT_LABEL[m.type]} · {warehouse} · {formatDateTime(m.clientCreatedAt)}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-lg font-extrabold tabular-nums">{m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}</span>
            <SyncBadge state={m.sync} />
          </span>
        </li>
      ))}
    </ul>
  );
}
