"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { RecentMovements } from "@/components/inventory/recent-movements";
import { db } from "@/db/local-db";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";

export default function Dashboard() {
  const { warehouses, active } = useActiveWarehouse();
  const data = useLiveQuery(async () => {
    const [products, stock] = await Promise.all([db.products.filter((p) => p.active).toArray(), db.stock.toArray()]);
    const totals = new Map<string, number>();
    const perWarehouse = new Map<string, number>();
    for (const s of stock) {
      totals.set(s.productId, (totals.get(s.productId) ?? 0) + s.quantity);
      perWarehouse.set(s.warehouseId, (perWarehouse.get(s.warehouseId) ?? 0) + s.quantity);
    }
    return {
      skus: products.length,
      units: [...totals.values()].reduce((a, b) => a + b, 0),
      low: products.filter((p) => (totals.get(p.id) ?? 0) <= p.reorderLevel).length,
      perWarehouse,
    };
  }, []);
  const max = Math.max(1, ...(data?.perWarehouse.values() ?? [1]));

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Dashboard</h1>
      <p className="mt-1 text-muted">
        {active ? `Working in ${active.name}. Figures come from this device and update as you work.` : "Add a warehouse to get started."}
      </p>

      <dl className="mt-6 grid grid-cols-3 divide-x divide-border rounded-lg border border-border bg-surface">
        {[
          ["Products", data?.skus],
          ["Units in stock", data?.units],
          ["Low stock", data?.low],
        ].map(([label, value]) => (
          <div key={label as string} className="p-4 md:p-6">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className={`mt-1 text-3xl font-extrabold tabular-nums md:text-5xl ${label === "Low stock" && (value as number) > 0 ? "text-maple" : ""}`}>
              {value ?? "–"}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="by-wh" className="rounded-lg border border-border bg-surface p-4 md:p-6">
          <h2 id="by-wh" className="text-lg font-bold">Stock by warehouse</h2>
          <ul className="mt-4 space-y-4">
            {warehouses.map((w) => {
              const units = data?.perWarehouse.get(w.id) ?? 0;
              return (
                <li key={w.id}>
                  <div className="flex justify-between text-sm font-medium">
                    <span>{w.name}</span>
                    <span className="tabular-nums">{units} units</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-sand">
                    <div className="h-full rounded-full bg-ink" style={{ width: `${(units / max) * 100}%` }} />
                  </div>
                </li>
              );
            })}
            {warehouses.length === 0 && <li className="text-muted">No warehouses on this device yet.</li>}
          </ul>
        </section>

        <section aria-labelledby="recent" className="rounded-lg border border-border bg-surface p-4 md:p-6">
          <h2 id="recent" className="text-lg font-bold">Recent movements</h2>
          <div className="mt-2"><RecentMovements limit={6} /></div>
        </section>
      </div>
    </div>
  );
}
