"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { BarList, Columns, Donut } from "@/components/charts/charts";
import { RecentMovements } from "@/components/inventory/recent-movements";
import { ProductThumb } from "@/components/products/product-thumb";
import { db } from "@/db/local-db";
import { buildDashboard } from "@/features/inventory/dashboard";
import { formatMoney, formatTotal } from "@/lib/format";
import type { ReactNode } from "react";

const DAYS = 14;

function Card({ title, action, className = "", children }: { title: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={`min-w-0 rounded-lg border border-border bg-surface p-4 md:p-6 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function Dashboard() {
  const d = useLiveQuery(async () => {
    const since = Date.now() - DAYS * 86_400_000;
    const [products, stock, warehouses, movements] = await Promise.all([
      db.products.toArray(), db.stock.toArray(), db.warehouses.toArray(), db.movements.where("clientCreatedAt").above(since).toArray(),
    ]);
    return buildDashboard(products, stock, warehouses, movements, Date.now(), DAYS);
  }, []);

  if (!d) return <p className="text-muted">Loading…</p>;
  const margin = d.retail > 0 ? Math.round(((d.retail - d.cost) / d.retail) * 100) : 0;
  const busy = d.daily.some((x) => x.in || x.out);
  const kpis = [
    { label: "Stock value", value: formatTotal(d.cost), note: "At purchase cost" },
    { label: "Retail value", value: formatTotal(d.retail), note: `${margin}% margin if all sold` },
    { label: "Units in stock", value: d.units.toLocaleString(), note: `${d.products} products` },
    { label: "Needs attention", value: String(d.low.length), note: d.out ? `${d.out} out of stock` : "Nothing out of stock", warn: d.low.length > 0 },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Dashboard</h1>
      <p className="mt-1 text-muted">Both warehouses together. Figures come from this device and update as you work.</p>

      <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-lg border border-border bg-surface p-4 md:p-5">
            <dt className="text-sm text-muted">{k.label}</dt>
            <dd className={`mt-1 truncate text-2xl font-extrabold tabular-nums md:text-3xl ${k.warn ? "text-maple" : ""}`}>{k.value}</dd>
            <dd className="mt-1 text-sm text-muted">{k.note}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 grid gap-4 lg:grid-cols-3 md:gap-6">
        <Card title={`Stock in and out, last ${DAYS} days`} className="lg:col-span-2">
          {busy ? (
            <Columns data={d.daily.map((x) => ({ day: x.day, a: x.in, b: x.out }))} aLabel="Stock in" bLabel="Stock out" />
          ) : (
            <p className="text-muted">No stock in or out in the last {DAYS} days. Bills and stock changes will show up here.</p>
          )}
        </Card>
        <Card title="Value by category">
          {d.byCategory.length ? <Donut parts={d.byCategory} /> : <p className="text-muted">Add stock to see how value splits.</p>}
        </Card>

        <Card title="Value by warehouse">
          <BarList items={d.byWarehouse.map((w) => ({ key: w.warehouse.id, label: w.warehouse.name, sub: `${w.units} units`, value: w.cost, text: formatTotal(w.cost) }))} />
          {d.byWarehouse.length === 0 && <p className="text-muted">No warehouses on this device yet.</p>}
        </Card>
        <Card title="Most valuable stock" className="lg:col-span-2" action={<Link href="/inventory" className="text-sm font-semibold underline">Open inventory</Link>}>
          {d.top.length ? (
            <BarList items={d.top.map((r) => ({
              key: r.product.id, label: r.product.name, sub: `${r.units} × ${formatMoney(r.product.purchasePrice)}`, value: r.cost, text: formatTotal(r.cost),
              lead: <ProductThumb product={r.product} className="size-11 text-sm" />,
            }))} />
          ) : <p className="text-muted">No products yet.</p>}
        </Card>

        <Card title="Restock soon" className="lg:col-span-2" action={d.low.length > 0 && <Link href="/inventory" className="text-sm font-semibold underline">Open inventory</Link>}>
          {d.low.length === 0 ? (
            <p className="text-muted">Every product is above its low-stock level.</p>
          ) : (
            <ul className="divide-y divide-border">
              {d.low.slice(0, 5).map((r) => (
                <li key={r.product.id}>
                  <Link href={`/products/${r.product.id}`} className="flex min-h-14 items-center gap-3 py-2.5">
                    <ProductThumb product={r.product} className="size-11 text-sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.product.name}</span>
                      <span className="block text-sm text-muted">Restock at {r.product.reorderLevel} or fewer</span>
                    </span>
                    <span className="text-right">
                      <span className="block text-xl font-extrabold tabular-nums">{r.units}</span>
                      <span className={`block text-sm font-medium ${r.units === 0 ? "text-terracotta" : "text-maple"}`}>{r.units === 0 ? "Out of stock" : "Low"}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Recent movements" action={<Link href="/inventory/movements" className="text-sm font-semibold underline">See all</Link>}>
          <RecentMovements limit={5} />
        </Card>
      </div>
    </div>
  );
}
