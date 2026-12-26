"use client";

import { isApproved } from "@/types/inventory";
import { ReportsSkeleton } from "@/components/ui/route-skeletons";
import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Boxes, Download, LayoutDashboard, PackageX, Receipt, Search, Trophy, TriangleAlert, Undo2, Users, Wallet, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BarList, Columns, Donut } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Pager, usePaged } from "@/components/ui/pager";
import { db } from "@/db/local-db";
import { lowStock, salesAndPurchases, stockReport, toCsv, valuation } from "@/features/reports/reports";
import { download } from "@/lib/download";
import { formatDateTime, formatMoney, formatTotal } from "@/lib/format";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;
const TABS: [string, string, LucideIcon][] = [
  ["overview", "Overview", LayoutDashboard], ["products", "Products", Trophy], ["team", "Team", Users], ["returns", "Returns", Undo2],
  ["stock", "Stock", Boxes], ["low", "Low stock", TriangleAlert], ["value", "Value", Wallet],
];
const PERIODS = [["1", "Today"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["custom", "From date"]] as const;
const REASON: Record<string, string> = { changed_mind: "Changed their mind", faulty: "Faulty", wrong_item: "Wrong item", other: "Other" };
const TIMED = ["overview", "products", "team", "returns"]; // tabs that follow the period
const SCOPED = ["overview", "products", "team", "returns", "low"]; // tabs that follow the warehouse

/** Pill buttons for choosing one option; scrolls sideways on a phone instead of wrapping. */
function Chips<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[] }) {
  return (
    <div role="group" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
      {options.map(([k, text]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={cn("h-9 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors", value === k ? "border-ink bg-ink text-sand" : "border-border bg-surface text-ink/80 hover:border-ink/40")}>{text}</button>
      ))}
    </div>
  );
}

function Delta({ now, before, invert }: { now: number; before: number; invert?: boolean }) {
  if (!before) return null;
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  if (pct === 0) return <span className="text-muted">No change</span>;
  const good = invert ? pct < 0 : pct > 0;
  const Icon = pct > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={cn("inline-flex items-center font-semibold", good ? "text-success" : "text-maple")}><Icon aria-hidden className="size-4" />{Math.abs(pct)}%</span>;
}

function Kpi({ label, value, icon: Icon, children, warn }: { label: string; value: ReactNode; icon: LucideIcon; children?: ReactNode; warn?: boolean }) {
  return (
    <div className="min-w-0 card p-4 md:p-5">
      <div className="flex items-center justify-between gap-2">
        <dt className="text-sm text-muted">{label}</dt>
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-coral/15 text-ink"><Icon className="size-4" /></span>
      </div>
      <dd className={cn("mt-2 truncate text-3xl font-extrabold tracking-tight tabular-nums", warn && "text-maple")}>{value}</dd>
      {children && <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">{children}</p>}
    </div>
  );
}

const Panel = ({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cn("min-w-0 card p-4 md:p-5", className)}>
    <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">{title}</h2>{action}</div>
    <div className="mt-3">{children}</div>
  </section>
);
const More = ({ onClick, children }: { onClick: () => void; children: string }) => <button type="button" onClick={onClick} className="min-h-8 text-sm font-semibold underline-offset-4 hover:underline">{children}</button>;
const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-dashed border-border p-6 text-center text-muted">{children}</p>;

const Table = ({ head, children }: { head: ReactNode[]; children: ReactNode }) => (
  <div className="overflow-x-auto card">
    <table className="w-full min-w-max text-left">
      <thead className="border-b border-border text-sm text-muted">
        <tr>{head.map((h, i) => <th key={i} className={cn("p-3 font-medium whitespace-nowrap", i > 0 && "text-right")}>{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-border">{children}</tbody>
    </table>
  </div>
);
const Td = ({ children, strong }: { children: ReactNode; strong?: boolean }) => <td className={cn("p-3 text-right tabular-nums whitespace-nowrap", strong && "font-semibold")}>{children}</td>;
const Name = ({ id, name, sku }: { id: string; name: string; sku: string }) => (
  <td className="p-3"><Link href={`/products/${id}`} className="font-semibold hover:underline">{name}</Link><span className="block text-sm text-muted">{sku}</span></td>
);

export default function Reports() {
  const [tab, setTab] = useState("overview");
  const [warehouseId, setWarehouseId] = useState("");
  const [days, setDays] = useState<"1" | "7" | "30" | "90" | "custom">("30");
  const [from, setFrom] = useState("");
  const [search, setSearch] = useState("");
  const data = useLiveQuery(async () => {
    const [products, stock, warehouses, bills, returns, users] = await Promise.all([db.products.toArray(), db.stock.toArray(), db.warehouses.filter((w) => w.active).toArray(), db.bills.toArray(), db.returns.toArray(), db.users.toArray()]);
    return { rows: stockReport(products, stock), warehouses: warehouses.sort((a, b) => a.name.localeCompare(b.name)), bills, returns, users };
  }, []);

  const { rows = [], warehouses = [], bills = [], returns = [], users = [] } = data ?? {};
  const wh = warehouses.find((w) => w.id === warehouseId);
  const scope = wh?.name ?? "Both warehouses";
  const dayCount = days !== "custom" ? Number(days) : from ? Math.min(366, Math.max(1, Math.round((new Date().setHours(0, 0, 0, 0) - new Date(`${from}T00:00`).getTime()) / DAY) + 1)) : 30;
  const period = days === "1" ? "today" : `the last ${dayCount} days`;

  const since = new Date().setHours(0, 0, 0, 0) - (dayCount - 1) * DAY;
  const sp = salesAndPurchases(bills, { days: dayCount, warehouseId: wh?.id, returns });
  const before = salesAndPurchases(bills, { days: dayCount, warehouseId: wh?.id, returns, now: since - DAY }); // the same length of time just before
  const low = lowStock(rows, wh?.id);
  const money = valuation(rows, warehouses);
  const inScope = (x: { warehouseId: string; clientCreatedAt: number }) => x.clientCreatedAt >= since && (!wh || x.warehouseId === wh.id);
  const byUser = users.map((u) => {
    const mine = bills.filter((b) => b.createdBy === u.id && inScope(b));
    const sum = (k: string) => mine.filter((b) => b.kind === k).reduce((t, b) => ({ n: t.n + 1, total: t.total + b.total }), { n: 0, total: 0 });
    return { user: u, sales: sum("sale"), purchases: sum("purchase") };
  }).filter((r) => r.sales.n + r.purchases.n > 0).sort((a, b) => b.sales.total - a.sales.total);
  const rets = returns.filter((r) => isApproved(r) && inScope(r)).sort((a, b) => b.clientCreatedAt - a.clientCreatedAt);
  const reasons = Object.entries(Object.groupBy(rets, (r) => r.reason)).map(([k, v]) => ({ key: k, n: v!.length, total: v!.reduce((t, r) => t + r.total, 0) })).sort((a, b) => b.total - a.total);
  const q = search.trim().toLowerCase();
  const stockRows = rows.filter((r) => !q || r.product.name.toLowerCase().includes(q) || r.product.sku.toLowerCase().includes(q));

  const topPage = usePaged(sp.top, days + from + warehouseId);
  const retPage = usePaged(rets, days + from + warehouseId);
  const stockPage = usePaged(stockRows, q);
  if (!data) return <ReportsSkeleton />;

  const out = low.filter((x) => x.qty === 0).length;
  const refunded = rets.reduce((n, r) => n + r.total, 0);
  const noBills = sp.sales.bills + sp.purchases.bills === 0;
  const stamp = new Date().toISOString().slice(0, 10);
  const save = (name: string, table: (string | number)[][]) => download(`north-${name}-${stamp}.csv`, toCsv(table), "text/csv");
  const dayText = (d: number) => new Date(d).toISOString().slice(0, 10);

  const exportCsv = () => {
    if (tab === "overview") save("sales-and-purchases", [["Date", "Sales", "Purchases"], ...sp.daily.map((d) => [dayText(d.day), d.sales, d.purchases])]);
    if (tab === "products") save("top-products", [["Product", "SKU", "Units sold", "Revenue"], ...sp.top.map((t) => [t.name, t.sku, t.units, t.revenue])]);
    if (tab === "team") save("by-user", [["User", "Sales bills", "Sales", "Purchase bills", "Purchases"], ...byUser.map((r) => [r.user.name, r.sales.n, r.sales.total, r.purchases.n, r.purchases.total])]);
    if (tab === "returns") save("returns", [["Return", "Bill", "Date", "Reason", "Restocked", "Refund"], ...rets.map((r) => [r.returnNo, r.billNo, dayText(r.clientCreatedAt), REASON[r.reason] ?? r.reason, r.restock ? "Yes" : "No", r.total])]);
    if (tab === "stock") save("stock", [["Product", "SKU", "Category", ...warehouses.map((w) => w.name), "Combined", "Cost each", "Value at cost"], ...rows.map((r) => [r.product.name, r.product.sku, r.product.category, ...warehouses.map((w) => r.byWarehouse[w.id] ?? 0), r.total, r.product.purchasePrice, r.cost])]);
    if (tab === "low") save("low-stock", [["Product", "SKU", "Scope", "In stock", "Low-stock level"], ...low.map((x) => [x.row.product.name, x.row.product.sku, scope, x.qty, x.level])]);
    if (tab === "value") save("valuation", [["Warehouse", "Units", "Value at cost", "Value at selling price"], ...money.byWarehouse.map((w) => [w.warehouse.name, w.units, w.cost, w.retail])]);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title="Reports" subtitle={`${scope} · ${TIMED.includes(tab) ? period : "right now"}. Figures come from this device and update as you work.`}
        actions={<Button variant="outlineLight" onClick={exportCsv}><Download aria-hidden className="size-4" />Download for Excel</Button>} />

      <nav aria-label="Report" className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {TABS.map(([k, label, Icon]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}
            className={cn("inline-flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 font-semibold transition-colors", tab === k ? "bg-ink text-sand shadow-sm" : "bg-surface text-ink/75 hover:bg-sand")}>
            <Icon aria-hidden className="size-4" />{label}
            {k === "low" && low.length > 0 && <span className={cn("rounded-full px-1.5 text-xs tabular-nums", tab === k ? "bg-sand/20" : "bg-maple/15 text-maple")}>{low.length}</span>}
          </button>
        ))}
      </nav>

      {(TIMED.includes(tab) || SCOPED.includes(tab)) && (
        <div className="mt-4 space-y-2">
          {TIMED.includes(tab) && (
            <div className="flex flex-wrap items-center gap-3">
              <Chips label="Period" value={days} onChange={setDays} options={PERIODS} />
              {days === "custom" && <label><span className="sr-only">From date</span><input type="date" value={from} max={new Date().toLocaleDateString("en-CA")} onChange={(e) => setFrom(e.target.value)} className={cn(inputClass, "mt-0 h-9 w-auto rounded-full")} /></label>}
            </div>
          )}
          {SCOPED.includes(tab) && warehouses.length > 1 && <Chips label="Warehouse" value={warehouseId} onChange={setWarehouseId} options={[["", "Both warehouses"], ...warehouses.map((w) => [w.id, w.name] as const)]} />}
        </div>
      )}

      {tab === "overview" && (
        <div className="mt-5 space-y-4">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Kpi label="Sales" value={formatTotal(sp.sales.total)} icon={Receipt}><Delta now={sp.sales.total} before={before.sales.total} />{before.sales.total ? <span>vs the period before</span> : <span>{sp.sales.units} units sold</span>}</Kpi>
            <Kpi label="Purchases" value={formatTotal(sp.purchases.total)} icon={Boxes}><Delta now={sp.purchases.total} before={before.purchases.total} invert /><span>{sp.purchases.units} units in</span></Kpi>
            <Kpi label="Sales minus purchases" value={formatTotal(sp.sales.total - sp.purchases.total)} icon={Wallet} warn={sp.sales.total < sp.purchases.total}>Cash in vs out, not profit</Kpi>
            <Kpi label="Bills" value={sp.sales.bills + sp.purchases.bills} icon={Receipt}><span>{sp.sales.bills} sales · {sp.purchases.bills} purchases</span></Kpi>
            <Kpi label="Average sale" value={sp.sales.bills ? formatMoney((sp.sales.total + sp.refunded) / sp.sales.bills) : "–"} icon={Trophy}><Delta now={sp.sales.bills ? sp.sales.total / sp.sales.bills : 0} before={before.sales.bills ? before.sales.total / before.sales.bills : 0} /><span>{sp.sales.units} units sold</span></Kpi>
            <Kpi label="Refunded" value={formatTotal(sp.refunded)} icon={Undo2} warn={sp.refunded > 0}>{rets.length} {rets.length === 1 ? "return" : "returns"}</Kpi>
          </dl>

          {noBills ? <Empty>No bills for {scope.toLowerCase()} {period}. Pick a longer period, or make a sale to see this fill up.</Empty> : (
            <>
              <Panel title="Sales and purchases per day"><Columns data={sp.daily.map((d) => ({ day: d.day, a: Math.max(0, d.sales), b: d.purchases }))} aLabel="Sales" bLabel="Purchases" fmt={formatTotal} /></Panel>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Best sellers" action={sp.top.length > 5 && <More onClick={() => setTab("products")}>See all</More>}>
                  {sp.top.length === 0 ? <p className="text-sm text-muted">No sales in this period.</p> : <BarList items={sp.top.slice(0, 5).map((t) => ({ key: t.sku, label: t.name, sub: `${t.units} sold`, value: t.revenue, text: formatTotal(t.revenue) }))} />}
                </Panel>
                <Panel title="Top sellers on the team" action={byUser.length > 0 && <More onClick={() => setTab("team")}>See team</More>}>
                  {byUser.length === 0 ? <p className="text-sm text-muted">No bills in this period.</p> : <BarList items={byUser.slice(0, 5).map((r) => ({ key: r.user.id, label: r.user.name, sub: `${r.sales.n} bills`, value: r.sales.total, text: formatTotal(r.sales.total), href: `/users/${r.user.id}` }))} />}
                </Panel>
              </div>
            </>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Needs your attention">
              <ul className="divide-y divide-border">
                {([
                  [PackageX, "Out of stock", out, "low"], [TriangleAlert, "Running low", low.length - out, "low"], [Undo2, `Returns ${period}`, rets.length, "returns"],
                ] as const).map(([Icon, label, n, go]) => (
                  <li key={label}>
                    <button type="button" onClick={() => setTab(go)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left hover:bg-sand/50">
                      <span aria-hidden className={cn("grid size-9 place-items-center rounded-full", n > 0 && go === "low" ? "bg-maple/15 text-maple" : "bg-sand")}><Icon className="size-4" /></span>
                      <span className="flex-1 font-medium">{label}</span>
                      <span className="text-xl font-extrabold tabular-nums">{n}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Stock value by warehouse" action={<More onClick={() => setTab("value")}>Details</More>}>
              <BarList items={money.byWarehouse.map((w) => ({ key: w.warehouse.id, label: w.warehouse.name, sub: `${w.units} units`, value: w.cost, text: formatTotal(w.cost) }))} />
            </Panel>
          </div>
        </div>
      )}

      {tab === "products" && (
        <div className="mt-5 space-y-3">
          {sp.top.length === 0 ? <Empty>No sales for {scope.toLowerCase()} {period}.</Empty> : (
            <>
              <Table head={["#", "Product", "Units sold", "Revenue"]}>
                {topPage.items?.map((t, i) => (
                  <tr key={t.sku}>
                    <td className="p-3 text-muted tabular-nums">{topPage.pager.page * topPage.pager.size + i + 1}</td>
                    <td className="p-3"><span className="font-semibold">{t.name}</span><span className="block text-sm text-muted">{t.sku}</span></td>
                    <Td>{t.units}</Td><Td strong>{formatMoney(t.revenue)}</Td>
                  </tr>
                ))}
              </Table>
              <Pager {...topPage.pager} />
            </>
          )}
        </div>
      )}

      {tab === "team" && (
        <div className="mt-5 space-y-4">
          {byUser.length === 0 ? <Empty>No bills for {scope.toLowerCase()} {period}.</Empty> : (
            <>
              <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {byUser.map((r, i) => (
                  <li key={r.user.id}>
                    <Link href={`/users/${r.user.id}`} className="block h-full card p-4 transition-shadow hover:shadow-md">
                      <span className="flex items-center gap-3">
                        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-sand font-bold">{r.user.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.user.name}</span><span className="block truncate text-sm text-muted">{r.user.jobTitle ?? r.user.email ?? r.user.username}</span></span>
                        {i === 0 && <span className="rounded-full bg-coral/20 px-2 py-0.5 text-xs font-semibold">Top</span>}
                      </span>
                      <span className="mt-3 block text-3xl font-extrabold tracking-tight tabular-nums">{formatTotal(r.sales.total)}</span>
                      <span className="text-sm text-muted">{r.sales.n} sales · {r.purchases.n} purchases ({formatTotal(r.purchases.total)})</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {tab === "returns" && (
        <div className="mt-5 space-y-4">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Returns" value={rets.length} icon={Undo2}>{scope}</Kpi>
            <Kpi label="Refunded" value={formatTotal(refunded)} icon={Receipt} />
            <Kpi label="Back in stock" value={rets.filter((r) => r.restock).length} icon={Boxes} />
            <Kpi label="Faulty, not restocked" value={rets.filter((r) => !r.restock).length} icon={TriangleAlert} warn={rets.some((r) => !r.restock)} />
          </dl>
          {rets.length === 0 ? <Empty>No returns for {scope.toLowerCase()} {period}.</Empty> : (
            <>
              <Panel title="Why items came back"><BarList items={reasons.map((r) => ({ key: r.key, label: REASON[r.key] ?? r.key, sub: `${r.n} ${r.n === 1 ? "return" : "returns"}`, value: r.total, text: formatTotal(r.total) }))} /></Panel>
              <ul className="divide-y divide-border overflow-hidden card">
                {retPage.items?.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 p-4">
                    <span><span className="block font-semibold">{r.returnNo} <span className="font-normal text-muted">· bill {r.billNo}</span></span><span className="block text-sm text-muted">{formatDateTime(r.clientCreatedAt)} · {REASON[r.reason] ?? r.reason}{r.restock ? "" : " · not restocked"}</span></span>
                    <span className="font-semibold tabular-nums">{formatMoney(r.total)}</span>
                  </li>
                ))}
              </ul>
              <Pager {...retPage.pager} />
            </>
          )}
        </div>
      )}

      {tab === "stock" && (
        <div className="mt-5 space-y-4">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Products" value={rows.length} icon={Boxes} />
            <Kpi label="Units in stock" value={rows.reduce((n, r) => n + r.total, 0).toLocaleString()} icon={Boxes} />
            <Kpi label="Value at cost" value={formatTotal(money.cost)} icon={Wallet} />
            <Kpi label="Out of stock" value={rows.filter((r) => r.total === 0).length} icon={PackageX} warn={rows.some((r) => r.total === 0)} />
          </dl>
          <label className="relative block">
            <span className="sr-only">Search stock</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or SKU" className={cn(inputClass, "mt-0 pl-11")} />
          </label>
          {stockRows.length === 0 ? <Empty>{q ? `No products match “${search}”.` : "No products on this device yet."}</Empty> : (
            <>
              <Table head={["Product", ...warehouses.map((w) => w.name), "Combined", "Value at cost"]}>
                {stockPage.items?.map((r) => (
                  <tr key={r.product.id}>
                    <Name id={r.product.id} name={r.product.name} sku={r.product.sku} />
                    {warehouses.map((w) => <Td key={w.id}>{r.byWarehouse[w.id] ?? 0}</Td>)}
                    <Td strong>{r.total}</Td><Td>{formatMoney(r.cost)}</Td>
                  </tr>
                ))}
              </Table>
              <Pager {...stockPage.pager} />
            </>
          )}
        </div>
      )}

      {tab === "low" && (
        <div className="mt-5 space-y-4">
          <dl className="grid grid-cols-3 gap-3">
            <Kpi label="Needs restocking" value={low.length} icon={TriangleAlert} warn={low.length > 0}>{scope}</Kpi>
            <Kpi label="Out of stock" value={out} icon={PackageX} warn={out > 0} />
            <Kpi label="Running low" value={low.length - out} icon={Boxes} />
          </dl>
          {low.length === 0 ? <Empty>Nothing is low. Every product is above its level.</Empty> : (
            <Table head={["Product", "In stock", "Low-stock level", "Status"]}>
              {low.map(({ row, qty, level }) => (
                <tr key={row.product.id}>
                  <Name id={row.product.id} name={row.product.name} sku={row.product.sku} />
                  <Td strong>{qty}</Td><Td>{level}</Td>
                  <td className={cn("p-3 text-right text-sm font-semibold", qty === 0 ? "text-maple" : "text-terracotta")}>{qty === 0 ? "Out of stock" : "Low"}</td>
                </tr>
              ))}
            </Table>
          )}
        </div>
      )}

      {tab === "value" && (
        <div className="mt-5 space-y-4">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Kpi label="Value at cost" value={formatTotal(money.cost)} icon={Wallet}>What the stock cost you</Kpi>
            <Kpi label="Value at selling price" value={formatTotal(money.retail)} icon={Receipt}>If it all sold at list price</Kpi>
            <Kpi label="Margin if all sold" value={money.retail ? `${Math.round(((money.retail - money.cost) / money.retail) * 100)}%` : "–"} icon={Trophy} />
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="By warehouse"><BarList items={money.byWarehouse.map((w) => ({ key: w.warehouse.id, label: w.warehouse.name, sub: `${w.units} units`, value: w.cost, text: formatTotal(w.cost) }))} /></Panel>
            <Panel title="By category"><Donut parts={money.byCategory.filter((c) => c.cost > 0).map((c) => ({ name: c.name, value: c.cost }))} /></Panel>
          </div>
          <p className="text-sm text-muted">Each product is valued at its current purchase cost.</p>
        </div>
      )}
    </div>
  );
}
