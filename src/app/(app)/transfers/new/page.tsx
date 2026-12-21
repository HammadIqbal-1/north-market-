"use client";

import { BackLink } from "@/components/ui/back-link";
import { PageHero } from "@/components/ui/page-hero";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCameraSupported } from "@/components/scan/camera-scanner";
import { CameraScanner } from "@/components/scan/lazy-camera-scanner";
import { ScanInput } from "@/components/scan/scan-input";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { inputClass } from "@/components/ui/field";
import { QtyStepper } from "@/components/ui/qty-stepper";
import { InsufficientStockError } from "@/db/repositories/movements";
import { findByCode } from "@/db/repositories/products";
import { createTransfer } from "@/db/repositories/transfers";
import { useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { useProducts } from "@/features/products/use-products";
import { beep } from "@/lib/beep";
import { cn } from "@/lib/utils";

export default function NewTransfer() {
  const router = useRouter();
  const { id: userId } = useSession();
  const { warehouses, active } = useActiveWarehouse();
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<{ productId: string; qty: number }[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [camera, setCamera] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cameraSupported = useCameraSupported();

  // Defaults follow the active warehouse until the person picks otherwise.
  const from = warehouses.find((w) => w.id === (fromId || active?.id)) ?? warehouses[0];
  const to = warehouses.find((w) => w.id === toId && w.id !== from?.id) ?? warehouses.find((w) => w.id !== from?.id);
  const rows = useProducts("", from?.id)?.filter((p) => p.active);
  const byId = new Map((rows ?? []).map((p) => [p.id, p]));
  const lines = cart.flatMap((c) => (byId.has(c.productId) ? [{ ...c, p: byId.get(c.productId)! }] : []));
  const short = lines.filter((l) => l.qty > l.p.inWarehouse);
  const units = lines.reduce((n, l) => n + l.qty, 0);
  const ready = !!from && !!to && lines.length > 0;

  const q = query.trim().toLowerCase();
  const matches = q ? (rows ?? []).filter((p) => [p.name, p.sku, p.barcode ?? ""].some((v) => v.toLowerCase().includes(q))).slice(0, 6) : [];

  const add = (productId: string, name: string) => {
    setCart((c) => (c.some((l) => l.productId === productId) ? c.map((l) => (l.productId === productId ? { ...l, qty: l.qty + 1 } : l)) : [...c, { productId, qty: 1 }]));
    setMessage({ ok: true, text: `Added ${name}` });
  };
  const setQty = (productId: string, qty: number) => setCart((c) => (qty < 1 ? c.filter((l) => l.productId !== productId) : c.map((l) => (l.productId === productId ? { ...l, qty } : l))));

  async function onScan(code: string) {
    const p = await findByCode(code);
    beep(!!p);
    if (p) add(p.id, p.name);
    else setMessage({ ok: false, text: `No active product matches “${code}”.` });
  }

  async function save(dispatch: boolean) {
    if (!from || !to) return;
    setBusy(true);
    setError("");
    try {
      const t = await createTransfer({ source: from, destinationId: to.id, lines: cart.map((c) => ({ productId: c.productId, quantity: c.qty })), userId, dispatch });
      router.replace(`/transfers/${t.id}`);
    } catch (e) {
      setError(e instanceof InsufficientStockError ? e.message : e instanceof RangeError ? e.message : "Couldn't save on this device. Try again.");
      setBusy(false);
    }
  }

  const select = cn(inputClass, "mt-1.5");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHero back={<BackLink href="/transfers">Transfers</BackLink>} title="New transfer" />

      <div className="mt-5 grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">From
          <select value={from?.id ?? ""} onChange={(e) => setFromId(e.target.value)} className={select}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
        </label>
        <label className="block text-sm font-medium">To
          <select value={to?.id ?? ""} onChange={(e) => setToId(e.target.value)} className={select}>{warehouses.filter((w) => w.id !== from?.id).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
        </label>
      </div>

      <div className="mt-5">
        <ScanInput onScan={onScan} onCamera={cameraSupported ? () => setCamera(true) : undefined} />
        <p role={message?.ok === false ? "alert" : "status"} className={cn("mt-2 min-h-5 text-sm font-medium", message?.ok ? "text-success" : "text-maple")}>{message?.text}</p>
        <label className="mt-1 block text-sm font-medium">
          Or search by name
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products in this warehouse" className={select} />
        </label>
        {matches.length > 0 && (
          <ul className="mt-2 divide-y divide-border overflow-hidden card">
            {matches.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => { add(p.id, p.name); setQuery(""); }} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left hover:bg-sand/50">
                  <span><span className="block font-medium">{p.name}</span><span className="block text-sm text-muted">{p.sku}</span></span>
                  <span className="text-sm text-muted">{p.inWarehouse} in {from?.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {lines.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-border p-8 text-center text-muted">Scan, type or search to add the products you&apos;re moving.</p>
      ) : (
        <ul className="mt-6 divide-y divide-border overflow-hidden card">
          {lines.map((l) => (
            <li key={l.productId} className="flex items-center gap-3 p-3 md:p-4">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{l.p.name}</span>
                <span className="block text-sm text-muted">{l.p.sku} · {l.p.inWarehouse} available in {from?.name}</span>
                {l.qty > l.p.inWarehouse && <span role="alert" className="block text-sm font-medium text-maple">Only {l.p.inWarehouse} available — you can save a draft but not dispatch</span>}
              </span>
              <QtyStepper label={l.p.name} value={l.qty} onChange={(n) => setQty(l.productId, n)} />
              <Button type="button" variant="secondary" aria-label={`Remove ${l.p.name}`} onClick={() => setQty(l.productId, 0)} className="size-11 px-0"><Trash2 aria-hidden className="size-4" /></Button>
            </li>
          ))}
        </ul>
      )}

      {error && <p role="alert" className="mt-4 text-sm font-medium text-maple">{error}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <Button size="lg" disabled={!ready || short.length > 0 || busy} onClick={() => setConfirm(true)}>Dispatch now</Button>
        <Button size="lg" variant="secondary" disabled={!ready || busy} onClick={() => void save(false)}>Save as draft</Button>
      </div>

      <ConfirmDialog open={confirm} title={`Dispatch ${units} ${units === 1 ? "unit" : "units"}?`} confirmLabel="Dispatch" busy={busy} error={error} onConfirm={() => void save(true)} onClose={() => setConfirm(false)}>
        <p>Stock leaves <strong>{from?.name}</strong> now and stays in transit until <strong>{to?.name}</strong> confirms receipt.</p>
      </ConfirmDialog>
      <CameraScanner open={camera} onClose={() => setCamera(false)} onScan={onScan} />
    </div>
  );
}
