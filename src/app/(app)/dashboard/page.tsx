"use client";

import { DashboardSkeleton } from "@/components/ui/route-skeletons";
import { Cabinet } from "@lucasmarkes/hairline/react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeftRight, ChartPie, PackageX, TrendingDown, TrendingUp, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { BusinessPulse } from "@/components/dashboard/business-pulse";
import { RecentMovements } from "@/components/inventory/recent-movements";
import { SetupChecklist } from "@/components/onboarding/setup-checklist";
import { ProductThumb } from "@/components/products/product-thumb";
import { db } from "@/db/local-db";
import { buildDashboard, netSold } from "@/features/inventory/dashboard";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { formatTotal } from "@/lib/format";
import { cn } from "@/lib/utils";

const RANGES = [7, 14, 30] as const;
const CAT = ["bg-coral", "bg-aurora-2", "bg-terracotta", "bg-maple", "bg-ink", "bg-sage"];

function Panel({ title, action, className, children }: { title: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn("card min-w-0 p-5 md:p-6", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Running total of stock in minus stock out, drawn as a filled line. */
function FlowChart({ daily }: { daily: { day: number; in: number; out: number }[] }) {
  const pts = daily.reduce<number[]>((a, x) => [...a, (a.at(-1) ?? 0) + x.in - x.out], []);
  const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), span = hi - lo || 1;
  const y = (v: number) => 56 - ((v - lo) / span) * 48;
  const x = (i: number) => (i / Math.max(1, pts.length - 1)) * 400;
  const line = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const net = pts[pts.length - 1] ?? 0;
  return (
    <figure className="mt-5">
      <svg viewBox="0 0 400 64" preserveAspectRatio="none" role="img" aria-label={`Net stock movement: ${net >= 0 ? "+" : ""}${net} units`} className="h-24 w-full overflow-visible text-coral md:h-32">
        <defs><linearGradient id="flow" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.45" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
        <line x1="0" x2="400" y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        <path d={`${line} L400 64 L0 64 Z`} fill="url(#flow)" />
        <path d={line} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-sm text-chrome-foreground/70">
        <span>{new Date(daily[0].day).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}</span>
        <span>Net {net >= 0 ? "+" : ""}{net} units</span>
        <span>Today</span>
      </figcaption>
    </figure>
  );
}

type Insight = { icon: LucideIcon; text: string; href: string; tone?: "alert" };

export default function Dashboard() {
  const router = useRouter();
  const { select } = useActiveWarehouse();
  const [days, setDays] = useState<(typeof RANGES)[number]>(14);
  const data = useLiveQuery(async () => {
    const since = Date.now() - days * 86_400_000;
    const [products, stock, warehouses, movements] = await Promise.all([
      db.products.toArray(), db.stock.toArray(), db.warehouses.toArray(), db.movements.where("clientCreatedAt").above(since).toArray(),
    ]);
    return { d: buildDashboard(products, stock, warehouses, movements, Date.now(), days), soldBy: netSold(movements) };
  }, [days]);

  if (!data) return <DashboardSkeleton />;
  const { d, soldBy } = data;
  const busy = d.daily.some((x) => x.in || x.out);
  const sumIn = d.daily.reduce((n, x) => n + x.in, 0);
  const sumOut = d.daily.reduce((n, x) => n + x.out, 0);
  const margin = d.retail > 0 ? Math.round(((d.retail - d.cost) / d.retail) * 100) : 0;
  const catTotal = d.byCategory.reduce((n, c) => n + c.value, 0) || 1;
  const units = d.byWarehouse.reduce((n, w) => n + w.units, 0) || 1;

  // Days of cover at the current selling pace; null when nothing sold in the period.
  const runway = (r: (typeof d.low)[number]) => { const perDay = (soldBy.get(r.product.id) ?? 0) / days; return perDay > 0 ? Math.floor(r.units / perDay) : null; };
  const queue = d.low.map((r) => ({ r, left: runway(r) })).sort((a, b) => (a.left ?? 999) - (b.left ?? 999));

  const insights: Insight[] = [];
  if (d.out) insights.push({ icon: PackageX, text: `${d.out} ${d.out === 1 ? "product is" : "products are"} sold out.`, href: "/purchases", tone: "alert" });
  const soon = queue.find((q) => q.left !== null && q.left > 0);
  if (soon) insights.push({ icon: TriangleAlert, text: `${soon.r.product.name} runs out in about ${soon.left} ${soon.left === 1 ? "day" : "days"} at the current pace.`, href: `/products/${soon.r.product.id}`, tone: "alert" });
  if (busy) insights.push(sumOut > sumIn
    ? { icon: TrendingDown, text: `${sumOut - sumIn} more units left than arrived in the last ${days} days.`, href: "/inventory/movements" }
    : { icon: TrendingUp, text: `Stock grew by ${sumIn - sumOut} units in the last ${days} days.`, href: "/inventory/movements" });
  const thin = d.byWarehouse.length > 1 ? [...d.byWarehouse].sort((a, b) => a.units - b.units)[0] : undefined;
  if (thin && thin.units / units < 0.1) insights.push({ icon: ArrowLeftRight, text: `${thin.warehouse.name} holds only ${Math.round((thin.units / units) * 100)}% of your units. Consider a transfer.`, href: "/transfers/new" });
  if (d.byCategory[0]) insights.push({ icon: ChartPie, text: `${d.byCategory[0].name} is ${Math.round((d.byCategory[0].value / catTotal) * 100)}% of your stock value.`, href: "/reports" });

  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Dashboard</h1>
        <div role="group" aria-label="Period" className="flex rounded-full bg-sand p-1">
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={days === r} onClick={() => setDays(r)}
              className={cn("min-h-9 rounded-full px-4 text-sm font-semibold", days === r ? "bg-coral text-on-coral" : "text-muted")}>{r} days</button>
          ))}
        </div>
      </header>

      <SetupChecklist />

      <BusinessPulse days={days} />

      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        <section aria-label="Stock value" className="dash-hero p-6 md:p-8 lg:col-span-8">
          <div className="relative">
            <p className="text-sm text-chrome-foreground/70">Stock value at cost, all warehouses</p>
            <p className="mt-2 truncate text-6xl font-extrabold leading-none tracking-tighter tabular-nums md:text-8xl">{formatTotal(d.cost)}</p>
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-2 text-sm text-chrome-foreground/80">
              <div><dt className="inline">Units </dt><dd className="inline font-bold text-chrome-foreground tabular-nums">{d.units}</dd></div>
              <div><dt className="inline">Products </dt><dd className="inline font-bold text-chrome-foreground tabular-nums">{d.products}</dd></div>
              <div><dt className="inline">Retail value </dt><dd className="inline font-bold text-chrome-foreground tabular-nums">{formatTotal(d.retail)}</dd></div>
              <div><dt className="inline">Margin </dt><dd className="inline font-bold text-chrome-foreground tabular-nums">{margin}%</dd></div>
            </dl>
            {busy ? <FlowChart daily={d.daily} /> : (
              <div className="mx-auto mt-4 max-w-[14rem] text-center">
                <Cabinet play aria-label="A rack of blades sliding in and out" />
                <p className="mt-2 text-sm text-chrome-foreground/70">No stock has moved in the last {days} days.</p>
              </div>
            )}
          </div>
        </section>

        <Panel title="Insights" className="lg:col-span-4">
          {insights.length ? (
            <ul className="-my-1 divide-y divide-border">
              {insights.slice(0, 5).map((i) => (
                <li key={i.text}>
                  <Link href={i.href} className="flex min-h-14 items-start gap-3 py-3 text-[15px] leading-snug">
                    <i.icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", i.tone === "alert" ? "text-maple" : "text-sage")} />
                    <span>{i.text}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">Nothing needs your attention.</p>}
        </Panel>

        <Panel title="Restock queue" className="lg:col-span-7" action={<Link href="/purchases" className="grid min-h-9 content-center rounded-full bg-coral px-4 text-sm font-semibold text-on-coral">Receive stock</Link>}>
          {queue.length === 0 ? <p className="py-6 text-center text-muted">Everything is above its reorder level.</p> : (
            <table className="w-full text-left text-[15px]">
              <thead className="text-sm text-muted">
                <tr><th className="pb-2 font-medium">Product</th><th className="pb-2 text-right font-medium">On hand</th><th className="pb-2 text-right font-medium">Reorder at</th><th className="pb-2 text-right font-medium">Cover</th></tr>
              </thead>
              <tbody className="divide-y divide-border border-t border-border">
                {queue.slice(0, 7).map(({ r, left }) => (
                  <tr key={r.product.id}>
                    <td className="py-2.5"><Link href={`/products/${r.product.id}`} className="flex items-center gap-3 font-semibold"><ProductThumb product={r.product} className="size-9" /><span className="truncate">{r.product.name}</span></Link></td>
                    <td className={cn("py-2.5 text-right font-extrabold tabular-nums", r.units === 0 && "text-maple")}>{r.units}</td>
                    <td className="py-2.5 text-right tabular-nums text-muted">{r.product.reorderLevel}</td>
                    <td className="py-2.5 text-right tabular-nums text-muted">{r.units === 0 ? "Sold out" : left === null ? "No sales" : `${left} d`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Where the value sits" className="lg:col-span-5">
          {d.byCategory.length ? (
            <>
              <div className="flex h-3 overflow-hidden rounded-full" role="img" aria-label="Stock value by category">
                {d.byCategory.slice(0, 6).map((c, i) => <span key={c.name} className={CAT[i]} style={{ width: `${(c.value / catTotal) * 100}%` }} />)}
              </div>
              <ul className="mt-4 space-y-2.5">
                {d.byCategory.slice(0, 6).map((c, i) => (
                  <li key={c.name} className="flex items-center gap-3 text-[15px]">
                    <span aria-hidden className={cn("size-3 shrink-0 rounded-sm", CAT[i])} />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className="tabular-nums text-muted">{Math.round((c.value / catTotal) * 100)}%</span>
                    <span className="w-20 text-right font-semibold tabular-nums">{formatTotal(c.value)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="text-muted">Add products with stock to see this.</p>}
        </Panel>

        <Panel title="Warehouses" className="lg:col-span-5">
          <ul className="space-y-3">
            {d.byWarehouse.map((w) => (
              <li key={w.warehouse.id}>
                <button type="button" onClick={() => { select(w.warehouse.id); router.push("/inventory"); }} className="block w-full text-left">
                  <span className="flex items-baseline justify-between gap-3"><b>{w.warehouse.name}</b><span className="text-sm tabular-nums text-muted">{w.units} units, {formatTotal(w.cost)}</span></span>
                  <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-sand"><span className="block h-full rounded-full bg-coral" style={{ width: `${(w.units / units) * 100}%` }} /></span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Recent movements" className="lg:col-span-7"><RecentMovements limit={6} /></Panel>
      </div>
    </div>
  );
}
