"use client";

import { MovementRowsSkeleton } from "@/components/ui/skeleton";
import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import { Search } from "lucide-react";
import { useState } from "react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { SyncBadge } from "@/components/sync/sync-badge";
import { inputClass } from "@/components/ui/field";
import { db } from "@/db/local-db";
import { MOVEMENT_LABEL } from "@/features/inventory/labels";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MovementType } from "@/types/inventory";

const LIMIT = 200;

export default function Movements() {
  const { active: warehouse } = useActiveWarehouse();
  const [query, setQuery] = useState("");
  const [type, setType] = useState<MovementType | "">("");
  const rows = useLiveQuery(async () => {
    if (!warehouse) return [];
    const [moves, products] = await Promise.all([
      db.movements.where("[warehouseId+clientCreatedAt]").between([warehouse.id, 0], [warehouse.id, Infinity]).reverse().limit(LIMIT).toArray(),
      db.products.toArray(),
    ]);
    const name = new Map(products.map((p) => [p.id, p.name]));
    return moves.map((m) => ({ m, product: name.get(m.productId) ?? "Unknown product" }));
  }, [warehouse?.id]);

  const q = query.trim().toLowerCase();
  const shown = rows?.filter(({ m, product }) => (!type || m.type === type) && (!q || product.toLowerCase().includes(q) || (m.reference ?? "").toLowerCase().includes(q)));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title="Inventory" subtitle={warehouse ? `Every stock change in ${warehouse.name}, newest first.` : "Add a warehouse to get started."}
        stats={[["Changes shown", String(shown?.length ?? 0)], ["Units in", String(shown?.reduce((n, { m }) => n + Math.max(0, m.quantityDelta), 0) ?? 0)], ["Units out", String(shown?.reduce((n, { m }) => n + Math.max(0, -m.quantityDelta), 0) ?? 0)]]} />
      <InventoryTabs />

      <div className="mt-5 flex flex-col gap-3 md:flex-row">
        <label className="relative block flex-1">
          <span className="sr-only">Search by product or reference</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by product or bill/transfer number" className={cn(inputClass, "mt-0 pl-11")} />
        </label>
        <label className="block">
          <span className="sr-only">Type</span>
          <select value={type} onChange={(e) => setType(e.target.value as MovementType | "")} className={cn(inputClass, "mt-0 md:w-52")}>
            <option value="">All types</option>
            {(Object.keys(MOVEMENT_LABEL) as MovementType[]).map((t) => <option key={t} value={t}>{MOVEMENT_LABEL[t]}</option>)}
          </select>
        </label>
      </div>

      {shown === undefined ? (
        <MovementRowsSkeleton />
      ) : shown.length === 0 ? (
        <p className="mt-8 text-muted">{rows?.length ? "No movements match these filters." : "No movements yet. Stock in, out, adjustments, bills and transfers will appear here."}</p>
      ) : (
        <>
          <ul className="mt-5 divide-y divide-border overflow-hidden card">
            {shown.map(({ m, product }) => (
              <li key={m.transactionId} className="flex items-center justify-between gap-3 p-4">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{product}</span>
                  <span className="block text-sm text-muted">
                    {MOVEMENT_LABEL[m.type]}{m.reference ? ` · ${m.reference}` : ""}{m.reason ? ` · ${m.reason}` : ""} · {formatDateTime(m.clientCreatedAt)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={cn("block text-xl font-extrabold tabular-nums", m.quantityDelta < 0 && "text-maple")}>{m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}</span>
                  <SyncBadge state={m.sync} />
                </span>
              </li>
            ))}
          </ul>
          {rows && rows.length >= LIMIT && <p className="mt-3 text-sm text-muted">Showing the latest {LIMIT}.</p>}
        </>
      )}
    </div>
  );
}
