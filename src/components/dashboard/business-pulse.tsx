"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDownRight, ArrowUpRight, Receipt, ShoppingCart, Truck, Package, CloudUpload, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BarList, Columns } from "@/components/charts/charts";
import { db } from "@/db/local-db";
import { useSession } from "@/features/auth/session";
import { salesAndPurchases } from "@/features/reports/reports";
import { formatMoney, formatTotal } from "@/lib/format";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;
const ACTIONS: [LucideIcon, string, string, string][] = [
  [ShoppingCart, "Make a sale", "Scan and bill a customer", "/sales"],
  [Receipt, "Receive stock", "Record goods that arrived", "/purchases"],
  [Truck, "Move stock", "Send between warehouses", "/transfers/new"],
  [Package, "Add a product", "Put a new item in the catalogue", "/products/new"],
];

function Change({ now, before }: { now: number; before: number }) {
  if (!before) return <span>no comparison yet</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return <span>same as before</span>;
  const Icon = pct > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={cn("inline-flex items-center font-semibold", pct > 0 ? "text-success" : "text-maple")}><Icon aria-hidden className="size-4" />{Math.abs(pct)}% {pct > 0 ? "up" : "down"}</span>;
}

function Card({ href, label, value, note, tone }: { href: string; label: string; value: ReactNode; note: ReactNode; tone?: "alert" }) {
  return (
    <Link href={href} className="block min-w-0 card p-4 transition-shadow hover:shadow-md md:p-5">
      <span className="text-sm text-muted">{label}</span>
      <span className={cn("mt-1 block truncate text-3xl font-extrabold tracking-tight tabular-nums", tone === "alert" && "text-maple")}>{value}</span>
      <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">{note}</span>
    </Link>
  );
}

/**
 * The owner's first look: how the shop is doing, in plain words, and what to do next.
 * Reads only date-indexed bills (two periods back), the small returns/users tables and a few counts, never the whole history.
 */
export function BusinessPulse({ days }: { days: number }) {
  const { name } = useSession();
  const data = useLiveQuery(async () => {
    const from = new Date().setHours(0, 0, 0, 0) - (2 * days - 1) * DAY; // this period and the one before it, for the comparison
    const range = (kind: string) => db.bills.where("[kind+clientCreatedAt]").between([kind, from], [kind, Infinity]).toArray();
    const [sales, purchases, returns, waiting, unsent] = await Promise.all([
      range("sale"), range("purchase"), db.returns.filter((r) => r.clientCreatedAt >= from).toArray(),
      db.transfers.where("status").equals("dispatched").count(), db.outbox.count(),
    ]);
    return { bills: [...sales, ...purchases], returns, waiting, unsent, now: Date.now() };
  }, [days]);
  const people = useLiveQuery(() => db.users.toArray(), []);
  if (!data) return null;

  const { bills, returns, now } = data;
  const period = salesAndPurchases(bills, { days, returns });
  const prior = salesAndPurchases(bills, { days, returns, now: now - days * DAY });
  const today = salesAndPurchases(bills, { days: 1, returns });
  const yesterday = salesAndPurchases(bills, { days: 1, returns, now: now - DAY });
  const hour = new Date(now).getHours();
  const who = new Map((people ?? []).map((u) => [u.id, u.name]));
  const team = new Map<string, number>();
  for (const b of bills) if (b.kind === "sale" && b.clientCreatedAt >= new Date(now).setHours(0, 0, 0, 0) - (days - 1) * DAY) team.set(b.createdBy, (team.get(b.createdBy) ?? 0) + b.total);
  const leaders = [...team].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const alerts = [
    data.waiting > 0 && { icon: Truck, text: `${data.waiting} ${data.waiting === 1 ? "transfer is" : "transfers are"} on the way and waiting to be received.`, href: "/transfers" },
    data.unsent > 0 && { icon: CloudUpload, text: `${data.unsent} ${data.unsent === 1 ? "change" : "changes"} saved on this computer will send when you're online.`, href: "/settings" },
  ].filter((x) => x !== false);

  return (
    <div className="mt-5 space-y-5">
      <div>
        <h2 className="text-xl font-extrabold">{hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}{name ? `, ${name.split(" ")[0]}` : ""}</h2>
        <p className="text-muted">Here&apos;s how the shop is doing. Tap any card for the details.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card href="/reports" label="Sold today" value={formatMoney(today.sales.total)} note={<><Change now={today.sales.total} before={yesterday.sales.total} /><span>vs yesterday</span></>} />
        <Card href="/sales" label="Customers served today" value={today.sales.bills} note={`${today.sales.units} items sold`} />
        <Card href="/reports" label={`Sold in ${days} days`} value={formatTotal(period.sales.total)} note={<><Change now={period.sales.total} before={prior.sales.total} /><span>vs the {days} before</span></>} />
        <Card href="/returns" label="Refunded to customers" value={formatTotal(period.refunded)} tone={period.refunded > 0 ? "alert" : undefined} note={`in ${days} days`} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {ACTIONS.map(([Icon, title, text, href]) => (
          <Link key={href} href={href} className="group flex min-h-20 items-center gap-3 rounded-2xl border border-border bg-surface p-3 hover:border-ink/40 md:p-4">
            <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-coral text-on-coral"><Icon className="size-5" /></span>
            <span className="min-w-0"><span className="block font-bold">{title}</span><span className="hidden text-sm text-muted md:block">{text}</span></span>
          </Link>
        ))}
      </div>

      {alerts.length > 0 && (
        <ul className="space-y-2">
          {alerts.map((a) => (
            <li key={a.href}><Link href={a.href} className="flex min-h-12 items-center gap-3 rounded-xl border border-terracotta/40 bg-surface px-4 py-2 text-[15px] font-medium"><a.icon aria-hidden className="size-5 shrink-0 text-terracotta" />{a.text}</Link></li>
          ))}
        </ul>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <section aria-label="Sales per day" className="min-w-0 card p-5 md:p-6 lg:col-span-7">
          <h2 className="text-lg font-bold">Money in and out, day by day</h2>
          <p className="mb-3 text-sm text-muted">Sold to customers vs spent on new stock.</p>
          <Columns data={period.daily.map((d) => ({ day: d.day, a: Math.max(0, d.sales), b: d.purchases }))} aLabel="Sold" bLabel="Spent on stock" fmt={formatTotal} />
        </section>
        <div className="grid min-w-0 gap-5 lg:col-span-5">
          <section aria-label="Best sellers" className="min-w-0 card p-5 md:p-6">
            <h2 className="mb-3 text-lg font-bold">What&apos;s selling best</h2>
            {period.top.length === 0 ? <p className="text-muted">No sales yet in this period.</p> : (
              <BarList items={period.top.slice(0, 5).map((t) => ({ key: t.id, label: t.name, sub: `${t.units} sold`, value: t.revenue, text: formatTotal(t.revenue), href: `/products/${t.id}` }))} />
            )}
          </section>
          <section aria-label="Team" className="min-w-0 card p-5 md:p-6">
            <h2 className="mb-3 text-lg font-bold">Who&apos;s selling</h2>
            {leaders.length === 0 ? <p className="text-muted">No sales yet in this period.</p> : (
              <BarList items={leaders.map(([id, total]) => ({ key: id, label: who.get(id) ?? "Staff", value: total, text: formatTotal(total), href: `/users/${id}` }))} />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
