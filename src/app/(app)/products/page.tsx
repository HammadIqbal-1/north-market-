"use client";

import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { ProductThumb } from "@/components/products/product-thumb";
import { ButtonLink } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { useProducts } from "@/features/products/use-products";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const Status = ({ active, low }: { active: boolean; low: boolean }) => (
  <span className={cn("text-sm font-medium", !active ? "text-muted" : low ? "text-maple" : "text-success")}>
    {!active ? "Inactive" : low ? "Low stock" : "In stock"}
  </span>
);

export default function Products() {
  const { role } = useSession();
  const { active: warehouse } = useActiveWarehouse();
  const [query, setQuery] = useState("");
  const products = useProducts(query, warehouse?.id);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Products</h1>
        {role === "owner" && (
          <div className="flex gap-2">
            <ButtonLink href="/products/import" variant="secondary">Import</ButtonLink>
            <ButtonLink href="/products/new"><Plus aria-hidden className="size-5" />New product</ButtonLink>
          </div>
        )}
      </div>

      <label className="relative mt-5 block">
        <span className="sr-only">Search products</span>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 mt-0.5 size-5 -translate-y-1/2 text-muted" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, SKU or barcode" className={cn(inputClass, "mt-0 pl-11")} />
      </label>

      {products === undefined ? (
        <p className="mt-8 text-muted">Loading products…</p>
      ) : products.length === 0 ? (
        <p className="mt-8 text-muted">{query ? `No products match “${query}”.` : "No products on this device yet. They'll appear after the first sync."}</p>
      ) : (
        <>
          <table className="mt-5 hidden w-full overflow-hidden rounded-lg border border-border bg-surface text-left md:table">
            <thead className="border-b border-border text-sm text-muted">
              <tr>
                <th className="p-3 font-medium">Product</th>
                <th className="p-3 font-medium">Category</th>
                <th className="p-3 text-right font-medium">{warehouse?.name ?? "Warehouse"}</th>
                <th className="p-3 text-right font-medium">All warehouses</th>
                <th className="p-3 text-right font-medium">Price</th>
                <th className="p-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-sand/50">
                  <td className="p-0">
                    <Link href={`/products/${p.id}`} className="flex items-center gap-3 p-3">
                      <ProductThumb product={p} className="size-11 text-sm" />
                      <span><span className="font-semibold">{p.name}</span><span className="block text-sm text-muted">{p.sku}</span></span>
                    </Link>
                  </td>
                  <td className="p-3">{p.category}</td>
                  <td className="p-3 text-right tabular-nums">{p.inWarehouse}</td>
                  <td className="p-3 text-right tabular-nums">{p.total}</td>
                  <td className="p-3 text-right tabular-nums">{formatMoney(p.sellingPrice)}</td>
                  <td className="p-3"><Status active={p.active} low={p.total <= p.reorderLevel} /></td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="mt-5 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface md:hidden">
            {products.map((p) => (
              <li key={p.id}>
                <Link href={`/products/${p.id}`} className="flex min-h-16 items-center gap-3 p-4">
                  <ProductThumb product={p} className="size-14 text-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className="block text-sm text-muted">{p.sku} · {p.category}</span>
                    <Status active={p.active} low={p.total <= p.reorderLevel} />
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-2xl font-extrabold tabular-nums">{p.inWarehouse}</span>
                    <span className="block text-xs text-muted">{p.total} total</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
