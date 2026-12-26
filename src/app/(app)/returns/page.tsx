"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Printer } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavReset } from "@/components/navigation/nav-link";
import { ReturnSlip } from "@/components/billing/return-slip";
import { decidedLine, REASON_LABEL } from "@/components/billing/return-details";
import { WaitingRefunds } from "@/components/billing/waiting-refunds";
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
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { findSalesByNumber, recentReturns, recordReturn, returnedQuantities, returnStatsToday, ReturnTooManyError } from "@/db/repositories/returns";
import { useSession } from "@/features/auth/session";
import { syncNow } from "@/features/sync/engine";
import { beep } from "@/lib/beep";
import { formatDateTime, formatMoney, formatTotal } from "@/lib/format";
import { isApproved, type Bill, type ReturnReason, type ReturnStatus, type SalesReturn } from "@/types/inventory";

const REASONS = Object.entries(REASON_LABEL) as [ReturnReason, string][];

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
  const needsApproval = role !== "owner";
  // A request or its answer should show up while someone is looking at this screen.
  useEffect(() => {
    const check = () => { if (document.visibilityState === "visible") void syncNow().catch(() => undefined); };
    check();
    const every = setInterval(check, 30_000);
    return () => clearInterval(every);
  }, []);
  // Owners see every return; salesmen only those from warehouses they work in.
  const scope = role === "owner" ? undefined : warehouseIds;
  const recent = useLiveQuery(() => recentReturns(scope, Infinity), [role, warehouseIds]);

  // Requests and finished returns are kept apart. With nothing picked, what needs attention opens first.
  const [picked, setTab] = useState<ReturnStatus | null>(null);
  const counts = { requested: 0, approved: 0, rejected: 0 };
  for (const r of recent ?? []) counts[r.status ?? "approved"]++;
  const tab = picked ?? (counts.requested ? "requested" : "approved");
  const { items, pager } = usePaged(recent?.filter((r) => (r.status ?? "approved") === tab), tab);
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
    const found = (await findSalesByNumber(code)).filter((b) => role === "owner" || (warehouseIds.includes(b.warehouseId) && b.createdBy === userId));
    reset();
    if (found.length === 0) { beep(false); return setMessage(needsApproval
      ? `No sale of yours has the number “${code}” on this device. If a colleague sold it, they or an admin handle the return.`
      : `No sales bill “${code}” on this device. Check the number, or sync first if it was sold on another computer.`); }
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
      setSlip(await recordReturn({ bill, lines: chosen.map((l) => ({ productId: l.productId, quantity: qty[l.productId] })), reason, restock: !faulty, userId, needsApproval }));
      setTab(needsApproval ? "requested" : "approved");
      reset();
    } catch (e) {
      setMessage(e instanceof ReturnTooManyError || e instanceof RangeError ? e.message : "Couldn't save on this device. Try again.");
      setConfirm(false);
      if (e instanceof ReturnTooManyError) setDone(await returnedQuantities(bill.id));
    } finally {
      setSaving(false);
    }
  }

  // The saved copy changes when the answer arrives, so show that one rather than what was saved first.
  const shown = slip && (recent?.find((r) => r.id === slip.id) ?? slip);
  if (shown && !isApproved(shown))
    return (
      <div className="mx-auto max-w-md">
        <section aria-label="Refund request" className="card p-5">
          <p className="text-sm text-muted">{shown.returnNo} · bill {shown.billNo}</p>
          <p className="text-3xl font-extrabold tracking-tight tabular-nums">{formatMoney(shown.total)}</p>
          <p role="status" className="mt-3 text-lg font-bold text-maple">{shown.status === "rejected" ? "Rejected. Don't give the money." : shown.sync === "failed" ? "The server refused this request. See Settings." : "Waiting for admin. Don't give the money yet."}</p>
          {shown.decidedAt && <p className="mt-1 text-sm text-muted">{shown.status === "rejected" ? "Rejected" : "Approved"} {decidedLine(shown)}</p>}
          {shown.decisionNote && <p className="mt-2 rounded-lg bg-sand p-3 text-sm"><b>Admin&apos;s note:</b> {shown.decisionNote}</p>}
          <p className="mt-2"><SyncBadge state={shown.sync} /></p>
          {shown.sync === "pending" && <p className="text-sm text-muted">It reaches the admin when you&apos;re connected.</p>}
          <Button size="lg" variant="secondary" className="mt-4 w-full" onClick={() => setSlip(null)}>Back to returns</Button>
        </section>
      </div>
    );

  if (shown)
    return (
      <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-[22rem_1fr] md:items-start md:gap-8 print:block">
        <ReturnSlip ret={shown} servedBy={shown.createdBy === userId ? name : "Staff"} />
        <aside className="order-first card p-4 md:sticky md:top-0 md:order-none print:hidden">
          <p className="text-sm text-muted">Return {shown.returnNo} · bill {shown.billNo}</p>
          <p className="text-3xl font-extrabold tracking-tight tabular-nums">{formatMoney(shown.total)}</p>
          <p className="text-sm text-muted">to refund</p>
          <p role="status" className="mt-2"><SyncBadge state={shown.sync} /></p>
          {shown.decidedAt && <p className="mt-1 text-sm font-medium">Approved {decidedLine(shown)}</p>}
          {shown.decisionNote && <p className="mt-2 rounded-lg bg-sand p-3 text-sm"><b>Admin&apos;s note:</b> {shown.decisionNote}</p>}
          <p className="mt-0.5 text-sm text-muted">{shown.restock ? "The pieces are back in stock on this device." : "Recorded as faulty. Stock was not changed."}</p>
          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-1">
            <Button size="lg" onClick={() => window.print()}><Printer aria-hidden className="size-5" />Print slip</Button>
            <Button size="lg" variant="secondary" onClick={() => setSlip(null)}>New return</Button>
          </div>
        </aside>
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title="Returns" subtitle={needsApproval ? "Scan the customer's receipt to ask an admin for a refund." : "Scan the customer's receipt to put returned items back in stock."}
        stats={[["Returns today", String(stats?.today ?? 0)], ["Refunded today", formatTotal(stats?.refunded ?? 0)], ["Pieces restocked today", String(stats?.pieces ?? 0)], ["Waiting for approval", String(counts.requested)]]} />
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
          <p className="text-sm text-muted">{bill.billNo}{bill.customerName && ` · ${bill.customerName}`} · {formatDateTime(bill.clientCreatedAt)}{bill.clientNo && bill.clientNo !== bill.billNo && <> · receipt label {bill.clientNo}</>}</p>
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
            <Button size="lg" disabled={units === 0} onClick={() => setConfirm(true)}>{needsApproval ? "Ask for refund" : "Return items"}</Button>
          </div>
        </section>
      )}

      <section aria-label="Returns list" className="mt-8">
        <Segmented label="Show returns" value={tab} onChange={setTab} options={[["requested", `Waiting (${counts.requested})`], ["approved", "Approved"], ["rejected", "Rejected"]]} />
        <div className="mt-3">
          {tab === "requested" && !needsApproval && counts.requested > 0 ? <WaitingRefunds /> : !items?.length ? (
            <p className="text-muted">{tab === "requested" ? "Nothing is waiting for approval." : tab === "approved" ? "No approved returns yet." : "No rejected requests."}</p>
          ) : (
            <>
              <ul className="card divide-y divide-border overflow-hidden">
                {items.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setSlip(r)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-sand/50">
                      <span><b>{r.returnNo}</b> <span className="text-sm text-muted">· bill {r.billNo} · {formatDateTime(r.clientCreatedAt)}{r.restock ? "" : " · not restocked"}{r.decidedAt ? ` · ${r.status === "rejected" ? "rejected" : "approved"} ${formatDateTime(r.decidedAt)}` : ""}{r.status === "requested" && r.sync === "failed" ? " · refused, see Settings" : ""}{r.decisionNote ? ` · “${r.decisionNote}”` : ""}</span></span>
                      <span className="font-semibold tabular-nums">{formatMoney(r.total)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <Pager {...pager} />
            </>
          )}
        </div>
      </section>

      <ConfirmDialog open={confirm} title={needsApproval ? "Ask for this refund?" : "Return these items?"} confirmLabel={needsApproval ? "Send request" : "Return items"} busy={saving} onConfirm={() => void submit()} onClose={() => setConfirm(false)}>
        <p>{units} {units === 1 ? "piece" : "pieces"} from {bill?.billNo}. Refund {formatMoney(refund)}.</p>
        <p className="mt-1 text-muted">{needsApproval ? "Don't give the money until an admin approves it." : faulty ? "Stock will not change." : "The pieces go back into stock."}</p>
      </ConfirmDialog>
      <CameraScanner open={camera} onClose={() => setCamera(false)} onScan={(c) => { setCamera(false); void onScan(c); }} />
    </div>
  );
}
