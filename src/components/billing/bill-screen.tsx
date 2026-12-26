"use client";

import { inputClass } from "@/components/ui/field";
import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import { Printer, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { useNavReset } from "@/components/navigation/nav-link";
import { BillHistory } from "@/components/billing/bill-history";
import { Receipt } from "@/components/billing/receipt";
import { useCameraSupported } from "@/components/scan/camera-scanner";
import { CameraScanner } from "@/components/scan/lazy-camera-scanner";
import { ScanInput } from "@/components/scan/scan-input";
import { SyncBadge } from "@/components/sync/sync-badge";
import { Button } from "@/components/ui/button";
import { QtyStepper } from "@/components/ui/qty-stepper";
import { db } from "@/db/local-db";
import { recordBill } from "@/db/repositories/bills";
import { InsufficientStockError } from "@/db/repositories/movements";
import { findByCode } from "@/db/repositories/products";
import { useCan, useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { useProducts } from "@/features/products/use-products";
import { beep } from "@/lib/beep";
import { formatDateTime, formatMoney, formatTotal } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Bill, BillKind } from "@/types/inventory";

const COPY = {
  sale: { title: "Sales", action: "Complete sale", empty: "Scan a barcode to start a bill. Each scan adds one item.", stock: "out" },
  purchase: { title: "Purchases", action: "Receive stock", empty: "Scan each product as it arrives. Each scan adds one unit.", stock: "in" },
} as const;

/** Supermarket-style flow: scan → lines → total → bill. Sales take stock out; purchases bring it in. */
export function BillScreen({ kind }: { kind: BillKind }) {
  const copy = COPY[kind];
  const { id: userId, name } = useSession();
  const allBills = useCan("bills");
  const { active: warehouse } = useActiveWarehouse();
  const rows = useProducts("", warehouse?.id);
  const [cart, setCart] = useState<{ productId: string; qty: number }[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [camera, setCamera] = useState(false);
  const cameraSupported = useCameraSupported();
  const [saving, setSaving] = useState(false);
  const [customer, setCustomer] = useState("");
  const [receipt, setReceipt] = useState<Bill | null>(null);
  const [history, setHistory] = useState(false);
  useNavReset(useCallback(() => { setReceipt(null); setHistory(false); }, []));
  const recent = useLiveQuery(
    () => db.bills.where("[kind+clientCreatedAt]").between([kind, new Date().setHours(0, 0, 0, 0)], [kind, Infinity]).reverse().filter((b) => b.warehouseId === warehouse?.id && (allBills || b.createdBy === userId)).limit(6).toArray(),
    [kind, allBills, userId, warehouse?.id],
  );

  // A bill made by someone else shows that person's name when this device knows them (admins do), never a raw id.
  const seller = useLiveQuery(async () => (receipt && receipt.createdBy !== userId ? (await db.users.get(receipt.createdBy))?.name : undefined), [receipt?.createdBy, userId]);
  const billReturns = useLiveQuery(async () => (receipt ? (await db.returns.toArray()).filter((r) => r.billId === receipt.id && r.status !== "rejected") : []), [receipt?.id]);
  const today = useLiveQuery(async () => {
    const from = new Date().setHours(0, 0, 0, 0);
    const bills = await db.bills.where("[kind+clientCreatedAt]").between([kind, from], [kind, Infinity]).filter((b) => b.warehouseId === warehouse?.id && (allBills || b.createdBy === userId)).toArray();
    return { total: bills.reduce((n, b) => n + b.total, 0), bills: bills.length, units: bills.reduce((n, b) => n + b.lines.reduce((m, l) => m + l.quantity, 0), 0) };
  }, [kind, warehouse?.id, allBills, userId]);

  const byId = new Map((rows ?? []).map((p) => [p.id, p]));
  const lines = cart.flatMap((c) => {
    const p = byId.get(c.productId);
    return p ? [{ ...c, p, price: kind === "sale" ? p.sellingPrice : p.purchasePrice }] : [];
  });
  const short = (l: (typeof lines)[number]) => kind === "sale" && l.qty > l.p.inWarehouse;
  const total = lines.reduce((n, l) => n + l.qty * l.price, 0);
  const units = lines.reduce((n, l) => n + l.qty, 0);
  const blocked = lines.some(short);

  async function onScan(code: string) {
    const p = await findByCode(code);
    if (!p) {
      beep(false);
      return setMessage({ ok: false, text: `No active product matches “${code}”. Check the barcode, or add the product first.` });
    }
    beep(true);
    setMessage({ ok: true, text: `Added ${p.name}` });
    setCart((c) => (c.some((l) => l.productId === p.id) ? c.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...c, { productId: p.id, qty: 1 }]));
  }

  const setQty = (productId: string, qty: number) =>
    setCart((c) => (qty < 1 ? c.filter((l) => l.productId !== productId) : c.map((l) => (l.productId === productId ? { ...l, qty } : l))));

  async function complete() {
    if (!warehouse || saving) return;
    setSaving(true);
    try {
      setReceipt(await recordBill({ kind, warehouse, lines: cart.map((c) => ({ productId: c.productId, quantity: c.qty })), userId, customerName: customer }));
      setCart([]);
      setCustomer("");
      setMessage(null);
    } catch (e) {
      setMessage({ ok: false, text: e instanceof InsufficientStockError ? e.message : "Couldn't save on this device. Try again." });
    } finally {
      setSaving(false);
    }
  }

  if (receipt)
    return (
      // Actions sit above the bill on phones and beside it (sticky) on desktop, so a long bill never pushes them off screen.
      <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-[22rem_1fr] md:items-start md:gap-8 print:block">
        <Receipt bill={receipt} servedBy={receipt.createdBy === userId ? name : (seller ?? "Staff")} />
        <aside className="order-first card p-4 md:sticky md:top-0 md:order-none print:hidden">
          <p className="text-sm text-muted">{receipt.kind === "sale" ? "Sale" : "Purchase"} {receipt.billNo}</p>
          <p className="text-3xl font-extrabold tracking-tight tabular-nums">{formatMoney(receipt.total)}</p>
          <p role="status" className="mt-1"><SyncBadge state={receipt.sync} /></p>
          <p className="mt-1 text-sm text-muted">{warehouse?.name}</p>
          {billReturns && billReturns.length > 0 && (
            <p className="mt-2 rounded-lg bg-maple/10 p-2 text-sm font-medium text-maple">Returned: {billReturns.map((r) => `${r.returnNo} (${formatMoney(r.total)}${r.status === "requested" ? ", waiting for approval" : ""})`).join(", ")}</p>
          )}
          {receipt.sync === "pending" && <p className="mt-0.5 text-sm text-muted">It will sync when you&apos;re connected.</p>}
          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-1">
            <Button size="lg" onClick={() => window.print()}><Printer aria-hidden className="size-5" />Print bill</Button>
            <Button size="lg" variant="secondary" onClick={() => setReceipt(null)}>{history ? "Back to history" : kind === "sale" ? "New sale" : "New purchase"}</Button>
          </div>
        </aside>
      </div>
    );

  if (history)
    return <BillHistory kind={kind} warehouseId={warehouse?.id} userId={userId} allBills={allBills} onOpen={setReceipt} onClose={() => setHistory(false)} />;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title={copy.title} subtitle={warehouse ? `Stock ${copy.stock} in ${warehouse.name}.` : "Add a warehouse to get started."}
        stats={[[kind === "sale" ? "Sold today" : "Received today", formatTotal(today?.total ?? 0)], ["Bills today", String(today?.bills ?? 0)], [kind === "sale" ? "Units sold today" : "Units received today", String(today?.units ?? 0)], ["In stock here", String(rows?.reduce((n, r) => n + r.inWarehouse, 0) ?? 0)]]} />

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div>
          <ScanInput onScan={onScan} onCamera={cameraSupported ? () => setCamera(true) : undefined} />
          <p role={message?.ok === false ? "alert" : "status"} className={cn("mt-2 min-h-5 text-sm font-medium", message?.ok ? "text-success" : "text-maple")}>{message?.text}</p>

          {lines.length === 0 ? (
            <p className="mt-6 rounded-lg border border-dashed border-border p-8 text-center text-muted">{copy.empty}</p>
          ) : (
            <ul className="mt-2 divide-y divide-border overflow-hidden card">
              {lines.map((l) => (
                <li key={l.productId} className="flex items-center gap-3 p-3 md:p-4">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{l.p.name}</span>
                    <span className="block text-sm text-muted">{l.p.sku} · {formatMoney(l.price)}</span>
                    {short(l) && <span role="alert" className="block text-sm font-medium text-maple">Only {l.p.inWarehouse} in stock here</span>}
                  </span>
                  <QtyStepper label={l.p.name} value={l.qty} onChange={(n) => setQty(l.productId, n)} />
                  <span className="w-20 text-right font-semibold tabular-nums">{formatMoney(l.qty * l.price)}</span>
                  <Button type="button" variant="secondary" aria-label={`Remove ${l.p.name} from bill`} onClick={() => setQty(l.productId, 0)} className="size-11 px-0"><Trash2 aria-hidden className="size-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className="space-y-4">
          <div className="sticky bottom-[4.5rem] card p-4 shadow-[0_-8px_16px_-12px_rgba(31,42,51,0.35)] lg:static lg:shadow-none">
            <div className="flex items-baseline justify-between">
              <span className="text-muted">{units} {units === 1 ? "item" : "items"}</span>
              <span className="text-3xl font-extrabold tabular-nums">{formatMoney(total)}</span>
            </div>
            {kind === "sale" && (
              <label className="mt-3 block text-sm font-medium">Customer name (optional)
                <input value={customer} onChange={(e) => setCustomer(e.target.value)} maxLength={80} autoComplete="off" placeholder="Walk-in customer" className={inputClass} />
              </label>
            )}
            <Button size="lg" className="mt-3 w-full" disabled={lines.length === 0 || blocked || saving || !warehouse} onClick={complete}>{copy.action}</Button>
            {lines.length > 0 && <Button size="lg" variant="secondary" className="mt-2 w-full" onClick={() => { setCart([]); setCustomer(""); }}>Clear bill</Button>}
          </div>

          <section aria-labelledby="recent-bills" className="card p-4">
            <h2 id="recent-bills" className="text-lg font-bold">Today&apos;s bills</h2>
            {!recent || recent.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No bills yet today.</p>
            ) : (
              <ul className="mt-2 divide-y divide-border">
                {recent.map((b) => (
                  <li key={b.id}>
                    <button type="button" onClick={() => setReceipt(b)} className="flex min-h-14 w-full items-center justify-between gap-2 py-2 text-left">
                      <span><span className="block font-medium">{b.billNo}</span><span className="block text-xs text-muted">{formatDateTime(b.clientCreatedAt)}</span></span>
                      <span className="text-right"><span className="block font-semibold tabular-nums">{formatMoney(b.total)}</span><SyncBadge state={b.sync} className="text-xs" /></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Button variant="secondary" className="mt-2 w-full" onClick={() => setHistory(true)}>View all history</Button>
          </section>
        </aside>
      </div>

      <CameraScanner open={camera} onClose={() => setCamera(false)} onScan={onScan} />
    </div>
  );
}
