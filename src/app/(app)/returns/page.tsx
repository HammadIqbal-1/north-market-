"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Printer } from "lucide-react";
import { useCallback, useState } from "react";
import { useNavReset } from "@/components/navigation/nav-link";
import { ReturnSlip } from "@/components/billing/return-slip";
import { useCameraSupported } from "@/components/scan/camera-scanner";
import { CameraScanner } from "@/components/scan/lazy-camera-scanner";
import { ScanInput } from "@/components/scan/scan-input";
import { SyncBadge } from "@/components/sync/sync-badge";
import { Button } from "@/components/ui/button";
import { Pager, usePaged } from "@/components/ui/pager";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { inputClass } from "@/components/ui/field";
import { PageHero } from "@/components/ui/page-hero";
import { QtyStepper } from "@/components/ui/qty-stepper";
import { Switch } from "@/components/ui/switch";
import { findSalesByNumber, recentReturns, recordReturn, returnedQuantities, returnStatsToday, ReturnTooManyError } from "@/db/repositories/returns";
import { useSession } from "@/features/auth/session";
import { beep } from "@/lib/beep";
import { formatDateTime, formatMoney, formatTotal } from "@/lib/format";
import type { Bill, ReturnReason, SalesReturn } from "@/types/inventory";

const REASONS: [ReturnReason, string][] = [["changed_mind", "Changed their mind"], ["faulty", "Faulty"], ["wrong_item", "Wrong item"], ["other", "Other"]];

/** Scan a sales receipt → choose what comes back → stock returns to the warehouse it was sold from. */
export default function Returns() {
  const { id: userId, name, role, warehouseIds } = useSession();
  const [bill, setBill] = useState<Bill | null>(null);
  const [choices, setChoices] = useState<Bill[]>([]);
  const [done, setDone] = useState<Map<string, number>>(new Map());
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason>("changed_mind");
  const [faulty, setFaulty] = useState(false);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [slip, setSlip] = useState<SalesReturn | null>(null);
  useNavReset(useCallback(() => setSlip(null), []));
  const [camera, setCamera] = useState(false);
  const cameraSupported = useCameraSupported();
  // Owners see every return; salesmen only those from warehouses they work in.
  const scope = role === "owner" ? undefined : warehouseIds;
  const recent = useLiveQuery(() => recentReturns(scope, Infinity), [role, warehouseIds]);

  const { items, pager } = usePaged(recent);
  const stats = useLiveQuery(() => returnStatsToday(scope), [role, warehouseIds]);

  const reset = () => { setBill(null); setQty({}); setFaulty(false); setReason("changed_mind"); setMessage(""); setConfirm(false); setChoices([]); };

  async function open(found: Bill) {
    beep(true);
    reset();
    setBill(found);
    setDone(await returnedQuantities(found.id));
  }

  async function onScan(code: string) {
    setSlip(null);
    const found = (await findSalesByNumber(code)).filter((b) => role === "owner" || warehouseIds.includes(b.warehouseId));
    reset();
    if (found.length === 0) { beep(false); return setMessage(`No sales bill “${code}” for your warehouses on this device. Check the number, or sync first if it was sold on another computer.`); }
    // Bill numbers are only unique per computer, so a clash needs a human choice.
    if (found.length > 1) { beep(true); setChoices(found); return; }
    await open(found[0]);
  }

  const lines = (bill?.lines ?? []).map((l) => ({ ...l, remaining: l.quantity - (done.get(l.productId) ?? 0) }));
  const chosen = lines.filter((l) => (qty[l.productId] ?? 0) > 0);
  const units = chosen.reduce((n, l) => n + qty[l.productId], 0);
  const refund = chosen.reduce((n, l) => n + qty[l.productId] * l.unitPrice, 0);

  async function submit() {
    if (!bill) return;
    setSaving(true);
    try {
      setSlip(await recordReturn({ bill, lines: chosen.map((l) => ({ productId: l.productId, quantity: qty[l.productId] })), reason, restock: !faulty, userId }));
      reset();
    } catch (e) {
      setMessage(e instanceof ReturnTooManyError || e instanceof RangeError ? e.message : "Couldn't save on this device. Try again.");
      setConfirm(false);
      if (e instanceof ReturnTooManyError) setDone(await returnedQuantities(bill.id));
    } finally {
      setSaving(false);
    }
  }

  if (slip)
    return (
      <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-[22rem_1fr] md:items-start md:gap-8 print:block">
        <ReturnSlip ret={slip} servedBy={slip.createdBy === userId ? name : "Staff"} />
        <aside className="order-first card p-4 md:sticky md:top-0 md:order-none print:hidden">
          <p className="text-sm text-muted">Return {slip.returnNo} · bill {slip.billNo}</p>
          <p className="text-3xl font-extrabold tracking-tight tabular-nums">{formatMoney(slip.total)}</p>
          <p className="text-sm text-muted">to refund</p>
          <p role="status" className="mt-2"><SyncBadge state={slip.sync} /></p>
          <p className="mt-0.5 text-sm text-muted">{slip.restock ? "The pieces are back in stock on this device." : "Recorded as faulty. Stock was not changed."}</p>
          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-1">
            <Button size="lg" onClick={() => window.print()}><Printer aria-hidden className="size-5" />Print slip</Button>
            <Button size="lg" variant="secondary" onClick={() => setSlip(null)}>New return</Button>
          </div>
        </aside>
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title="Returns" subtitle="Scan the customer's receipt to put returned items back in stock."
        stats={[["Returns today", String(stats?.today ?? 0)], ["Refunded today", formatTotal(stats?.refunded ?? 0)], ["Pieces restocked today", String(stats?.pieces ?? 0)], ["All returns", String(stats?.all ?? 0)]]} />
      <div className="mt-5">
        <ScanInput onScan={onScan} onCamera={cameraSupported ? () => setCamera(true) : undefined} label="Scan or type the bill number" submitLabel="Find" />
        <p role={message ? "alert" : "status"} className="mt-2 min-h-5 text-sm font-medium text-maple">{message}</p>
      </div>

      {choices.length > 1 && (
        <section aria-label="Choose the bill" className="card mt-2 p-4">
          <p className="font-semibold">More than one bill has this number. Which one is the customer holding?</p>
          <ul className="mt-2 divide-y divide-border">
            {choices.map((b) => (
              <li key={b.id}><button type="button" onClick={() => void open(b)} className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left">
                <span>{b.billNo}{b.clientNo && b.clientNo !== b.billNo && <span className="text-sm text-muted"> (receipt {b.clientNo})</span>} <span className="text-sm text-muted">{formatDateTime(b.clientCreatedAt)}, {b.lines.length} {b.lines.length === 1 ? "item" : "items"}</span></span>
                <span className="font-semibold tabular-nums">{formatMoney(b.total)}</span>
              </button></li>
            ))}
          </ul>
        </section>
      )}

      {bill && (
        <section aria-label="Bill" className="card mt-2 p-4 md:p-6">
          <p className="text-sm text-muted">{bill.billNo} · {formatDateTime(bill.clientCreatedAt)}{bill.clientNo && bill.clientNo !== bill.billNo && <> · receipt label {bill.clientNo}</>}</p>
          <ul className="mt-2 divide-y divide-border">
            {lines.map((l) => (
              <li key={l.productId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{l.name}</p>
                  <p className="text-sm text-muted">{l.sku} · sold {l.quantity} at {formatMoney(l.unitPrice)}{l.quantity > l.remaining ? ` · ${l.quantity - l.remaining} already returned` : ""}</p>
                </div>
                {l.remaining > 0 ? (
                  <QtyStepper label={l.name} value={qty[l.productId] ?? 0} onChange={(n) => setQty({ ...qty, [l.productId]: Math.max(0, Math.min(n, l.remaining)) })} />
                ) : <span className="text-sm font-semibold text-muted">Fully returned</span>}
              </li>
            ))}
          </ul>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-medium">Reason
              <select value={reason} onChange={(e) => setReason(e.target.value as ReturnReason)} className={inputClass}>
                {REASONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
            <div className="flex items-center justify-between gap-3 text-sm font-medium">
              <span>Faulty, don&apos;t restock<span className="block text-xs font-normal text-muted">Refund is recorded; stock count stays the same.</span></span>
              <Switch checked={faulty} onChange={setFaulty} label="Faulty, don't restock" />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p><span className="text-sm text-muted">Refund for {units} {units === 1 ? "piece" : "pieces"}</span><span className="block text-3xl font-extrabold tabular-nums">{formatMoney(refund)}</span></p>
            <Button size="lg" disabled={units === 0} onClick={() => setConfirm(true)}>Return items</Button>
          </div>
        </section>
      )}

      {recent && recent.length > 0 && (
        <section aria-label="Returns history" className="mt-8">
          <h2 className="pb-2 text-sm text-muted">Returns history</h2>
          <ul className="card divide-y divide-border">
            {items?.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setSlip(r)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-sand/50">
                  <span><b>{r.returnNo}</b> <span className="text-sm text-muted">· bill {r.billNo} · {formatDateTime(r.clientCreatedAt)}{r.restock ? "" : " · not restocked"}</span></span>
                  <span className="font-semibold tabular-nums">{formatMoney(r.total)}</span>
                </button>
              </li>
            ))}
          </ul>
          <Pager {...pager} />
        </section>
      )}

      <ConfirmDialog open={confirm} title="Return these items?" confirmLabel="Return items" busy={saving} onConfirm={() => void submit()} onClose={() => setConfirm(false)}>
        <p>{units} {units === 1 ? "piece" : "pieces"} from {bill?.billNo}. Refund {formatMoney(refund)}.</p>
        <p className="mt-1 text-muted">{faulty ? "Stock will not change." : "The pieces go back into stock."}</p>
      </ConfirmDialog>
      <CameraScanner open={camera} onClose={() => setCamera(false)} onScan={(c) => { setCamera(false); void onScan(c); }} />
    </div>
  );
}
