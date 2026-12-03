"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { RecentMovements } from "@/components/inventory/recent-movements";
import { StockDialog } from "@/components/inventory/stock-dialog";
import { inputClass } from "@/components/ui/field";
import { useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { useProducts, type ProductRow } from "@/features/products/use-products";
import { cn } from "@/lib/utils";

export default function Inventory() {
  const { id: userId } = useSession();
  const { active: warehouse } = useActiveWarehouse();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ProductRow | null>(null);
  const [notice, setNotice] = useState("");
  const products = useProducts(query, warehouse?.id)?.filter((p) => p.active);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Inventory</h1>
      <p className="mt-1 text-muted">{warehouse ? `Stock in ${warehouse.name}. Pick a product to record a change.` : "Add a warehouse to get started."}</p>

      {notice && (
        <p role="status" className="mt-4 rounded-lg border border-border bg-surface p-3 text-sm font-medium text-success">{notice}</p>
      )}

      <label className="relative mt-5 block">
        <span className="sr-only">Search products</span>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 mt-0.5 size-5 -translate-y-1/2 text-muted" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, SKU or barcode" className={cn(inputClass, "mt-0 pl-11")} />
      </label>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div>
          {products === undefined ? (
            <p className="text-muted">Loading products…</p>
          ) : products.length === 0 ? (
            <p className="text-muted">{query ? `No products match “${query}”.` : "No active products on this device yet."}</p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
              {products.map((p) => {
                const low = p.total <= p.reorderLevel; // threshold is company-wide, not per warehouse
                return (
                  <li key={p.id}>
                    <button type="button" disabled={!warehouse} onClick={() => setSelected(p)} className="flex min-h-16 w-full items-center justify-between gap-3 p-4 text-left hover:bg-sand/50">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{p.name}</span>
                        <span className="block text-sm text-muted">{p.sku}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className={cn("block text-2xl font-extrabold tabular-nums", low && "text-maple")}>{p.inWarehouse}</span>
                        {low && <span className="block text-xs font-medium text-maple">Low stock</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <section aria-labelledby="recent" className="h-fit rounded-lg border border-border bg-surface p-4">
          <h2 id="recent" className="text-lg font-bold">Recent changes</h2>
          <div className="mt-2"><RecentMovements warehouseId={warehouse?.id} /></div>
        </section>
      </div>

      {warehouse && (
        <StockDialog product={selected} warehouse={warehouse} userId={userId} onClose={() => setSelected(null)} onSaved={setNotice} />
      )}
    </div>
  );
}
