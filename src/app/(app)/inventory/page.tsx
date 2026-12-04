"use client";

import { LayoutGrid, List, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { StockDialog, type Op } from "@/components/inventory/stock-dialog";
import { StockActions, StockStatus } from "@/components/inventory/stock-bits";
import { ProductThumb } from "@/components/products/product-thumb";
import { inputClass } from "@/components/ui/field";
import { useCan, useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { useProducts, type ProductRow } from "@/features/products/use-products";
import { formatMoney, formatTotal } from "@/lib/format";
import { cn } from "@/lib/utils";

type Filter = "all" | "low" | "out";
type Sort = "name" | "stock" | "value";
const SORTS: Record<Sort, (a: ProductRow, b: ProductRow) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  stock: (a, b) => a.inWarehouse - b.inWarehouse || a.name.localeCompare(b.name),
  value: (a, b) => b.valueHere - a.valueHere,
};

const control = cn(inputClass, "mt-0 h-11");

export default function Inventory() {
  const { id: userId } = useSession();
  const seeCost = useCan("cost"); // purchase cost, margin and stock value are for admins
  const canAdjust = useCan("stock");
  const { active: warehouse } = useActiveWarehouse();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [view, setView] = useState<"list" | "grid">("list");
  const [selected, setSelected] = useState<{ product: ProductRow; op: Op } | null>(null);
  const [notice, setNotice] = useState("");
  const all = useProducts(query, warehouse?.id)?.filter((p) => p.active);

  const categories = useMemo(() => [...new Set(all?.map((p) => p.category))].sort(), [all]);
  const inCategory = all?.filter((p) => !category || p.category === category);
  const low = inCategory?.filter((p) => p.total <= p.reorderLevel) ?? [];
  const out = inCategory?.filter((p) => p.inWarehouse === 0) ?? [];
  const rows = (filter === "low" ? low : filter === "out" ? out : inCategory)?.toSorted(SORTS[sort]);
  const open = (product: ProductRow, op: Op) => { setNotice(""); setSelected({ product, op }); };

  const sum = (f: (p: ProductRow) => number) => inCategory?.reduce((n, p) => n + f(p), 0);
  const stats = [
    ["Units here", sum((p) => p.inWarehouse)?.toLocaleString()],
    ...(seeCost ? [
      ["Stock value", inCategory && formatTotal(sum((p) => p.valueHere)!)],
      ["Retail value", inCategory && formatTotal(sum((p) => p.inWarehouse * p.sellingPrice)!)],
    ] : []),
    ["Need attention", inCategory && String(new Set([...low, ...out]).size)],
  ];
  const disabled = !warehouse;

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Inventory</h1>
      <p className="mt-1 text-muted">{warehouse ? `What ${warehouse.name} holds${seeCost ? ", what it cost and what it is worth" : ""}.` : "Add a warehouse to get started."}</p>
      {canAdjust && <InventoryTabs />}

      <dl className={cn("mt-5 grid grid-cols-2 gap-3", seeCost ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-border bg-surface p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 truncate text-2xl font-extrabold tabular-nums">{value ?? "–"}</dd>
          </div>
        ))}
      </dl>

      {notice && (
        <p role="status" className="mt-4 rounded-lg border border-border bg-surface p-3 text-sm font-medium text-success">
          {notice} <Link href="/inventory/movements" className="underline">See movements</Link>
        </p>
      )}

      <div className="mt-5 space-y-3">
        <div className="flex flex-col gap-3 md:flex-row">
          <label className="relative block flex-1">
            <span className="sr-only">Search products</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, SKU or barcode" className={cn(control, "pl-11")} />
          </label>
          <div className="grid grid-cols-2 gap-3 md:flex">
            <label><span className="sr-only">Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={cn(control, "md:w-44")}>
                <option value="">All categories</option>
                {categories.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label><span className="sr-only">Sort by</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={cn(control, "md:w-48")}>
                <option value="name">Sort: Name</option>
                <option value="stock">Sort: Lowest stock</option>
                {seeCost && <option value="value">Sort: Highest value</option>}
              </select>
            </label>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div role="group" aria-label="Filter stock" className="flex gap-1 rounded-lg bg-sand p-1">
            {([["all", "All", inCategory?.length], ["low", "Low", low.length], ["out", "Out here", out.length]] as const).map(([key, label, n]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                className={cn("h-10 rounded-md px-3 text-sm font-semibold", filter === key ? "bg-ink text-sand" : "text-ink/70")}>
                {label}{n !== undefined && <span className="ml-1.5 tabular-nums opacity-70">{n}</span>}
              </button>
            ))}
          </div>
          <div role="group" aria-label="View" className="hidden gap-1 rounded-lg bg-sand p-1 sm:flex">
            {([["list", List, "List"], ["grid", LayoutGrid, "Grid"]] as const).map(([key, Icon, label]) => (
              <button key={key} type="button" aria-pressed={view === key} aria-label={`${label} view`} onClick={() => setView(key)}
                className={cn("grid size-10 place-items-center rounded-md", view === key ? "bg-ink text-sand" : "text-ink/70")}><Icon aria-hidden className="size-5" /></button>
            ))}
          </div>
        </div>
      </div>

      {rows === undefined ? (
        <p className="mt-8 text-muted">Loading stock…</p>
      ) : rows.length === 0 ? (
        <p className="mt-8 text-muted">{query ? `No products match “${query}”.` : filter === "all" ? "No active products on this device yet." : "Nothing here. Every product in this view is fine."}</p>
      ) : (
        <>
          {view === "list" && (
            <table className="mt-5 hidden w-full overflow-hidden rounded-lg border border-border bg-surface text-left md:table">
              <thead className="border-b border-border text-sm text-muted">
                <tr>
                  <th className="p-3 font-medium">Product</th>
                  <th className="p-3 text-right font-medium">On hand</th>
                  {seeCost && <th className="p-3 text-right font-medium">Cost each</th>}
                  <th className="p-3 text-right font-medium">Sells for</th>
                  {seeCost && <th className="p-3 text-right font-medium">Value</th>}
                  <th className="p-3 font-medium">Status</th>
                  {canAdjust && <th className="p-3"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((p) => (
                  <tr key={p.id} className="align-middle">
                    <td className="p-3">
                      <Link href={`/products/${p.id}`} className="flex items-center gap-3">
                        <ProductThumb product={p} className="size-14 text-lg" />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{p.name}</span>
                          <span className="block text-sm text-muted">{p.sku} · {p.category}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="p-3 text-right">
                      <span className="block text-2xl font-extrabold tabular-nums">{p.inWarehouse}</span>
                      <span className="block text-xs text-muted">{p.elsewhere} elsewhere</span>
                    </td>
                    {seeCost && <td className="p-3 text-right tabular-nums">{formatMoney(p.purchasePrice)}</td>}
                    <td className="p-3 text-right tabular-nums">{formatMoney(p.sellingPrice)}</td>
                    {seeCost && <td className="p-3 text-right font-semibold tabular-nums">{formatMoney(p.valueHere)}</td>}
                    <td className="p-3"><StockStatus p={p} /></td>
                    {canAdjust && <td className="p-3"><StockActions p={p} size="sm" disabled={disabled} onOpen={open} className="justify-end" /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Cards: the only layout on phones, and the grid view elsewhere. */}
          <ul className={cn("mt-5 grid gap-3", view === "list" ? "md:hidden" : "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 sm:gap-4")}>
            {rows.map((p) => (
              <li key={p.id} className="flex flex-col rounded-lg border border-border bg-surface p-3">
                <Link href={`/products/${p.id}`} className={cn("flex gap-3", view === "grid" && "sm:flex-col")}>
                  <ProductThumb product={p} className={cn("size-20 text-xl", view === "grid" && "sm:aspect-square sm:size-auto sm:text-4xl")} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{p.name}</span>
                        <span className="block truncate text-sm text-muted">{p.sku} · {p.category}</span>
                      </span>
                      <span className="text-right">
                        <span className="block text-3xl leading-none font-extrabold tabular-nums">{p.inWarehouse}</span>
                        <span className="text-xs text-muted">here</span>
                      </span>
                    </span>
                    <span className="mt-1.5 block"><StockStatus p={p} /></span>
                  </span>
                </Link>
                <dl className={cn("mt-3 grid gap-2 border-t border-border pt-3 text-sm", seeCost ? "grid-cols-3" : "grid-cols-1")}>
                  {(seeCost ? [["Cost each", formatMoney(p.purchasePrice)], ["Sells for", formatMoney(p.sellingPrice)], ["Value", formatMoney(p.valueHere)]] : [["Sells for", formatMoney(p.sellingPrice)]]).map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>
                  ))}
                </dl>
                {canAdjust && <StockActions p={p} disabled={disabled} onOpen={open} className="mt-3" />}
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
