"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { StockDialog, type Op } from "@/components/inventory/stock-dialog";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { useProducts, type ProductRow } from "@/features/products/use-products";
import { cn } from "@/lib/utils";

type Filter = "all" | "low" | "out";

const ACTIONS: { op: Op; label: string }[] = [
  { op: "stock_in", label: "In" },
  { op: "stock_out", label: "Out" },
  { op: "adjustment", label: "Adjust" },
];

function Status({ p }: { p: ProductRow }) {
  if (p.inWarehouse === 0) return <span className="text-sm font-medium text-terracotta">Out of stock here</span>;
  if (p.total <= p.reorderLevel) return <span className="text-sm font-medium text-maple">Low stock</span>;
  return <span className="text-sm text-muted">In stock</span>;
}

export default function Inventory() {
  const { id: userId } = useSession();
  const { active: warehouse } = useActiveWarehouse();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<{ product: ProductRow; op: Op } | null>(null);
  const [notice, setNotice] = useState("");
  const all = useProducts(query, warehouse?.id)?.filter((p) => p.active);

  const low = all?.filter((p) => p.total <= p.reorderLevel) ?? [];
  const out = all?.filter((p) => p.inWarehouse === 0) ?? [];
  const units = all?.reduce((n, p) => n + p.inWarehouse, 0) ?? 0;
  const rows = filter === "low" ? low : filter === "out" ? out : all;
  const open = (product: ProductRow, op: Op) => { setNotice(""); setSelected({ product, op }); };

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Inventory</h1>
      <p className="mt-1 text-muted">{warehouse ? `Stock held in ${warehouse.name}.` : "Add a warehouse to get started."}</p>
      <InventoryTabs />

      <dl className="mt-5 grid grid-cols-3 divide-x divide-border rounded-lg border border-border bg-surface">
        {[["Products", all?.length], ["Units here", all && units], ["Need attention", all && new Set([...low, ...out]).size]].map(([label, value]) => (
          <div key={label as string} className="p-4 md:p-5">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 text-2xl font-extrabold tabular-nums md:text-4xl">{value ?? "–"}</dd>
          </div>
        ))}
      </dl>

      {notice && (
        <p role="status" className="mt-4 rounded-lg border border-border bg-surface p-3 text-sm font-medium text-success">
          {notice} <Link href="/inventory/movements" className="underline">See movements</Link>
        </p>
      )}

      <div className="mt-5 flex flex-col gap-3 md:flex-row">
        <label className="relative block flex-1">
          <span className="sr-only">Search products</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, SKU or barcode" className={cn(inputClass, "mt-0 pl-11")} />
        </label>
        <div role="group" aria-label="Filter stock" className="flex gap-1 rounded-lg bg-sand p-1">
          {([["all", "All", all?.length], ["low", "Low", low.length], ["out", "Out here", out.length]] as const).map(([key, label, n]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
              className={cn("h-10 flex-1 rounded-md px-3 text-sm font-semibold md:flex-none", filter === key ? "bg-ink text-sand" : "text-ink/70")}>
              {label}{n !== undefined && <span className="ml-1.5 tabular-nums opacity-70">{n}</span>}
            </button>
          ))}
        </div>
      </div>

      {rows === undefined ? (
        <p className="mt-8 text-muted">Loading stock…</p>
      ) : rows.length === 0 ? (
        <p className="mt-8 text-muted">{query ? `No products match “${query}”.` : filter === "all" ? "No active products on this device yet." : "Nothing here. Every product in this view is fine."}</p>
      ) : (
        <>
          <table className="mt-5 hidden w-full overflow-hidden rounded-lg border border-border bg-surface text-left md:table">
            <thead className="border-b border-border text-sm text-muted">
              <tr>
                <th className="p-3 font-medium">Product</th>
                <th className="p-3 text-right font-medium">On hand</th>
                <th className="p-3 text-right font-medium">Elsewhere</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 text-right font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="p-3"><span className="block font-semibold">{p.name}</span><span className="block text-sm text-muted">{p.sku}</span></td>
                  <td className="p-3 text-right text-2xl font-extrabold tabular-nums">{p.inWarehouse}</td>
                  <td className="p-3 text-right tabular-nums text-muted">{p.elsewhere}</td>
                  <td className="p-3"><Status p={p} /></td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1.5">
                      {ACTIONS.map(({ op, label }) => (
                        <Button key={op} size="sm" variant="secondary" disabled={!warehouse} aria-label={`${label}: ${p.name}`} onClick={() => open(p, op)}>{label}</Button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="mt-5 space-y-3 md:hidden">
            {rows.map((p) => (
              <li key={p.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className="block text-sm text-muted">{p.sku} · {p.elsewhere} elsewhere</span>
                    <Status p={p} />
                  </span>
                  <span className="text-3xl font-extrabold tabular-nums">{p.inWarehouse}</span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {ACTIONS.map(({ op, label }) => (
                    <Button key={op} variant="secondary" disabled={!warehouse} aria-label={`${label}: ${p.name}`} onClick={() => open(p, op)}>{label}</Button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {warehouse && (
        <StockDialog product={selected?.product ?? null} initialOp={selected?.op} warehouse={warehouse} userId={userId} onClose={() => setSelected(null)} onSaved={setNotice} />
      )}
    </div>
  );
}
