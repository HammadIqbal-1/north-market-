"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Minus, Plus, Printer, Trash2 } from "lucide-react";
import { useState } from "react";
import { Receipt } from "@/components/billing/receipt";
import { CameraScanner, useCameraSupported } from "@/components/scan/camera-scanner";
import { ScanInput } from "@/components/scan/scan-input";
import { SyncBadge } from "@/components/sync/sync-badge";
import { Button } from "@/components/ui/button";
import { db } from "@/db/local-db";
import { recordBill } from "@/db/repositories/bills";
import { InsufficientStockError } from "@/db/repositories/movements";
import { findByCode } from "@/db/repositories/products";
import { useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { useProducts } from "@/features/products/use-products";
import { beep } from "@/lib/beep";
import { formatDateTime, formatMoney } from "@/lib/format";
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
  const { active: warehouse } = useActiveWarehouse();
  const rows = useProducts("", warehouse?.id);
  const [cart, setCart] = useState<{ productId: string; qty: number }[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [camera, setCamera] = useState(false);
  const cameraSupported = useCameraSupported();
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<Bill | null>(null);
  const recent = useLiveQuery(
    () => db.bills.where("[kind+clientCreatedAt]").between([kind, 0], [kind, Infinity]).reverse().limit(8).toArray(),
    [kind],
  );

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
      setReceipt(await recordBill({ kind, warehouse, lines: cart.map((c) => ({ productId: c.productId, quantity: c.qty })), userId }));
      setCart([]);
      setMessage(null);
    } catch (e) {
      setMessage({ ok: false, text: e instanceof InsufficientStockError ? e.message : "Couldn't save on this device. Try again." });
    } finally {
      setSaving(false);
    }
  }

  if (receipt)
    return (
      <div className="mx-auto max-w-md">
        <p role="status" className="mb-4 text-center font-medium text-success print:hidden">
          {receipt.kind === "sale" ? "Sale" : "Purchase"} saved on this device. It will sync when you&apos;re connected.
        </p>
        <Receipt bill={receipt} warehouseName={warehouse?.id === receipt.warehouseId ? warehouse.name : undefined} servedBy={receipt.createdBy === userId ? name : receipt.createdBy} />
        <div className="mt-4 flex gap-3 print:hidden">
          <Button size="lg" className="flex-1" onClick={() => window.print()}><Printer aria-hidden className="size-5" />Print bill</Button>
          <Button size="lg" variant="secondary" onClick={() => setReceipt(null)}>{kind === "sale" ? "New sale" : "New purchase"}</Button>
        </div>
      </div>
    );

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">{copy.title}</h1>
      <p className="mt-1 text-muted">{warehouse ? `Stock ${copy.stock} in ${warehouse.name}.` : "Add a warehouse to get started."}</p>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div>
          <ScanInput onScan={onScan} onCamera={cameraSupported ? () => setCamera(true) : undefined} />
          <p role={message?.ok === false ? "alert" : "status"} className={cn("mt-2 min-h-5 text-sm font-medium", message?.ok ? "text-success" : "text-maple")}>{message?.text}</p>

          {lines.length === 0 ? (
            <p className="mt-6 rounded-lg border border-dashed border-border p-8 text-center text-muted">{copy.empty}</p>
          ) : (
            <ul className="mt-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
              {lines.map((l) => (
                <li key={l.productId} className="flex items-center gap-3 p-3 md:p-4">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{l.p.name}</span>
                    <span className="block text-sm text-muted">{l.p.sku} · {formatMoney(l.price)}</span>
                    {short(l) && <span role="alert" className="block text-sm font-medium text-maple">Only {l.p.inWarehouse} in stock here</span>}
                  </span>
                  <div className="flex items-center">
                    <Button type="button" variant="secondary" aria-label={`Remove one ${l.p.name}`} onClick={() => setQty(l.productId, l.qty - 1)} className="size-11 px-0"><Minus aria-hidden className="size-4" /></Button>
                    <input
                      aria-label={`Quantity of ${l.p.name}`} inputMode="numeric" value={l.qty} onFocus={(e) => e.target.select()}
                      onChange={(e) => { const n = parseInt(e.target.value, 10); if (n > 0) setQty(l.productId, n); }}
                      className="h-11 w-14 bg-transparent text-center text-lg font-extrabold tabular-nums"
                    />
                    <Button type="button" variant="secondary" aria-label={`Add one ${l.p.name}`} onClick={() => setQty(l.productId, l.qty + 1)} className="size-11 px-0"><Plus aria-hidden className="size-4" /></Button>
                  </div>
                  <span className="w-20 text-right font-semibold tabular-nums">{formatMoney(l.qty * l.price)}</span>
                  <Button type="button" variant="secondary" aria-label={`Remove ${l.p.name} from bill`} onClick={() => setQty(l.productId, 0)} className="size-11 px-0"><Trash2 aria-hidden className="size-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className="space-y-4">
          <div className="sticky bottom-[4.5rem] rounded-lg border border-border bg-surface p-4 shadow-[0_-8px_16px_-12px_rgba(31,42,51,0.35)] lg:static lg:shadow-none">
            <div className="flex items-baseline justify-between">
              <span className="text-muted">{units} {units === 1 ? "item" : "items"}</span>
              <span className="text-3xl font-extrabold tabular-nums">{formatMoney(total)}</span>
            </div>
            <Button size="lg" className="mt-3 w-full" disabled={lines.length === 0 || blocked || saving || !warehouse} onClick={complete}>{copy.action}</Button>
            {lines.length > 0 && <Button size="lg" variant="secondary" className="mt-2 w-full" onClick={() => setCart([])}>Clear bill</Button>}
          </div>

          <section aria-labelledby="recent-bills" className="rounded-lg border border-border bg-surface p-4">
            <h2 id="recent-bills" className="text-lg font-bold">Recent bills</h2>
            {!recent || recent.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No bills yet on this device.</p>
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
          </section>
        </aside>
      </div>

      <CameraScanner open={camera} onClose={() => setCamera(false)} onScan={onScan} />
    </div>
  );
}
