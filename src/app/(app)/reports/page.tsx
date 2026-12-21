"use client";

import { ReportsSkeleton } from "@/components/ui/route-skeletons";
import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { Download } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BarList, Columns, Donut } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { db } from "@/db/local-db";
import { lowStock, salesAndPurchases, stockReport, toCsv, valuation } from "@/features/reports/reports";
import { download } from "@/lib/download";
import { formatMoney, formatTotal } from "@/lib/format";
import { cn } from "@/lib/utils";

const TABS = [["stock", "Stock"], ["low", "Low stock"], ["sales", "Sales and purchases"], ["value", "Valuation"]] as const;
const RANGES = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"]] as const;
type Tab = (typeof TABS)[number][0];

const Tile = ({ label, value, hint, warn }: { label: string; value: ReactNode; hint?: string; warn?: boolean }) => (
  <div className="min-w-0 card p-4">
    <dt className="text-sm text-muted">{label}</dt>
    <dd className={cn("mt-1 truncate text-2xl font-extrabold tabular-nums", warn && "text-maple")}>{value}</dd>
    {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
  </div>
);

const Table = ({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: string }) => (
  <div className="mt-4 overflow-x-auto card">
    <table className="w-full min-w-max text-left">
      <thead className="border-b border-border text-sm text-muted">
        <tr>{head.map((h, i) => <th key={i} className={cn("p-3 font-medium whitespace-nowrap", i > 0 && "text-right")}>{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-border">{children}</tbody>
    </table>
    {empty && <p className="p-6 text-center text-muted">{empty}</p>}
  </div>
);
const Td = ({ children, strong }: { children: ReactNode; strong?: boolean }) => <td className={cn("p-3 text-right tabular-nums whitespace-nowrap", strong && "font-semibold")}>{children}</td>;
const Name = ({ id, name, sku }: { id: string; name: string; sku: string }) => (
  <td className="p-3"><Link href={`/products/${id}`} className="font-semibold hover:underline">{name}</Link><span className="block text-sm text-muted">{sku}</span></td>
);

export default function Reports() {
  const [tab, setTab] = useState<Tab>("stock");
  const [warehouseId, setWarehouseId] = useState("");
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const data = useLiveQuery(async () => {
    const [products, stock, warehouses, bills, returns] = await Promise.all([db.products.toArray(), db.stock.toArray(), db.warehouses.filter((w) => w.active).toArray(), db.bills.toArray(), db.returns.toArray()]);
    return { rows: stockReport(products, stock), warehouses: warehouses.sort((a, b) => a.name.localeCompare(b.name)), bills, returns };
  }, []);

  if (!data) return <ReportsSkeleton />;
  const { rows, warehouses, bills, returns } = data;
  const wh = warehouses.find((w) => w.id === warehouseId);
  const scope = wh?.name ?? "Both warehouses";
  const low = lowStock(rows, wh?.id);
  const money = valuation(rows, warehouses);
  const sp = salesAndPurchases(bills, { days: Number(days), warehouseId: wh?.id, returns });
  const stamp = new Date().toISOString().slice(0, 10);
  const save = (name: string, table: (string | number)[][]) => download(`north-${name}-${stamp}.csv`, toCsv(table), "text/csv");

  const exportCsv = () => {
    if (tab === "stock") save("stock", [["Product", "SKU", "Category", ...warehouses.map((w) => w.name), "Combined", "Cost each", "Value at cost"], ...rows.map((r) => [r.product.name, r.product.sku, r.product.category, ...warehouses.map((w) => r.byWarehouse[w.id] ?? 0), r.total, r.product.purchasePrice, r.cost])]);
    if (tab === "low") save("low-stock", [["Product", "SKU", "Scope", "In stock", "Low-stock level"], ...low.map((x) => [x.row.product.name, x.row.product.sku, scope, x.qty, x.level])]);
    if (tab === "sales") save("sales-and-purchases", [["Date", "Sales", "Purchases"], ...sp.daily.map((d) => [new Date(d.day).toISOString().slice(0, 10), d.sales, d.purchases])]);
    if (tab === "value") save("valuation", [["Warehouse", "Units", "Value at cost", "Value at selling price"], ...money.byWarehouse.map((w) => [w.warehouse.name, w.units, w.cost, w.retail])]);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title="Reports" subtitle="Figures come from this device and update as you work."
        actions={<Button variant="outlineLight" onClick={exportCsv}><Download aria-hidden className="size-4" />Download for Excel</Button>}
        stats={[[`Sales, ${days} days`, formatTotal(sp.sales.total)], [`Purchases, ${days} days`, formatTotal(sp.purchases.total)], ["Refunded", formatTotal(sp.refunded)], ["Bills", String(sp.sales.bills + sp.purchases.bills)]]} />

      <div className="mt-5 -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0"><Segmented label="Report" value={tab} onChange={setTab} options={TABS} /></div>

      {(tab === "low" || tab === "sales") && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="text-sm font-medium">
            <span className="sr-only">Warehouse</span>
            <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="h-11 card px-3 font-medium dark:bg-background">
              <option value="">Both warehouses</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
          {tab === "sales" && <Segmented label="Time range" value={days} onChange={setDays} options={RANGES} />}
        </div>
      )}

      {tab === "stock" && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label="Products" value={rows.length} />
            <Tile label="Units in stock" value={rows.reduce((n, r) => n + r.total, 0).toLocaleString()} />
            <Tile label="Value at cost" value={formatTotal(money.cost)} />
            <Tile label="Out of stock" value={rows.filter((r) => r.total === 0).length} warn={rows.some((r) => r.total === 0)} />
          </dl>
          <Table head={["Product", ...warehouses.map((w) => w.name), "Combined", "Value at cost"]} empty={rows.length === 0 ? "No products on this device yet." : undefined}>
            {rows.map((r) => (
              <tr key={r.product.id}>
                <Name id={r.product.id} name={r.product.name} sku={r.product.sku} />
                {warehouses.map((w) => <Td key={w.id}>{r.byWarehouse[w.id] ?? 0}</Td>)}
                <Td strong>{r.total}</Td>
                <Td>{formatMoney(r.cost)}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}

      {tab === "low" && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
            <Tile label="Needs restocking" value={low.length} warn={low.length > 0} hint={scope} />
            <Tile label="Out of stock" value={low.filter((x) => x.qty === 0).length} warn={low.some((x) => x.qty === 0)} />
            <Tile label="Running low" value={low.filter((x) => x.qty > 0).length} />
          </dl>
          <Table head={["Product", "In stock", "Low-stock level", "Status"]} empty={low.length === 0 ? "Nothing is low. Every product is above its level." : undefined}>
            {low.map(({ row, qty, level }) => (
              <tr key={row.product.id}>
                <Name id={row.product.id} name={row.product.name} sku={row.product.sku} />
                <Td strong>{qty}</Td><Td>{level}</Td>
                <td className={cn("p-3 text-right text-sm font-semibold", qty === 0 ? "text-maple" : "text-terracotta")}>{qty === 0 ? "Out of stock" : "Low"}</td>
              </tr>
            ))}
          </Table>
        </>
      )}

      {tab === "sales" && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label="Sales" value={formatTotal(sp.sales.total)} hint={`${sp.sales.bills} ${sp.sales.bills === 1 ? "bill" : "bills"} · ${sp.sales.units} units${sp.refunded > 0 ? ` · ${formatTotal(sp.refunded)} refunded` : ""}`} />
            <Tile label="Purchases" value={formatTotal(sp.purchases.total)} hint={`${sp.purchases.bills} ${sp.purchases.bills === 1 ? "bill" : "bills"} · ${sp.purchases.units} units`} />
            <Tile label="Average sale" value={sp.sales.bills ? formatMoney((sp.sales.total + sp.refunded) / sp.sales.bills) : "–"} />
            <Tile label="Sales minus purchases" value={formatTotal(sp.sales.total - sp.purchases.total)} warn={sp.sales.total < sp.purchases.total} hint="Cash in vs cash out, not profit" />
          </dl>
          {sp.sales.bills + sp.purchases.bills === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-border p-8 text-center text-muted">No bills in the last {days} days for {scope.toLowerCase()}.</p>
          ) : (
            <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <section className="min-w-0 card p-4">
                <h2 className="text-lg font-bold">Units sold and bought per day</h2>
                <div className="mt-3"><Columns data={sp.daily.map((d) => ({ day: d.day, a: d.salesUnits, b: d.purchaseUnits }))} aLabel="Sold" bLabel="Bought" /></div>
              </section>
              <section className="min-w-0 card p-4">
                <h2 className="text-lg font-bold">Top sellers</h2>
                {sp.top.length === 0 ? <p className="mt-2 text-sm text-muted">No sales in this period.</p> : (
                  <div className="mt-3"><BarList items={sp.top.slice(0, 6).map((t) => ({ key: t.sku, label: t.name, sub: `${t.units} sold`, value: t.revenue, text: formatTotal(t.revenue) }))} /></div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {tab === "value" && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
            <Tile label="Value at cost" value={formatTotal(money.cost)} hint="What the stock cost you" />
            <Tile label="Value at selling price" value={formatTotal(money.retail)} hint="If it all sold at list price" />
            <Tile label="Margin if all sold" value={money.retail ? `${Math.round(((money.retail - money.cost) / money.retail) * 100)}%` : "–"} />
          </dl>
          <p className="mt-3 text-sm text-muted">Each product is valued at its current purchase cost.</p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <section className="min-w-0 card p-4">
              <h2 className="text-lg font-bold">By warehouse</h2>
              <div className="mt-3"><BarList items={money.byWarehouse.map((w) => ({ key: w.warehouse.id, label: w.warehouse.name, sub: `${w.units} units`, value: w.cost, text: formatTotal(w.cost) }))} /></div>
            </section>
            <section className="min-w-0 card p-4">
              <h2 className="text-lg font-bold">By category</h2>
              <div className="mt-3"><Donut parts={money.byCategory.filter((c) => c.cost > 0).map((c) => ({ name: c.name, value: c.cost }))} /></div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
