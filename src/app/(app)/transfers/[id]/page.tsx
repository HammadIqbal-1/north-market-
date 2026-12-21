"use client";

import { TransferDetailSkeleton } from "@/components/ui/route-skeletons";
import { BackLink } from "@/components/ui/back-link";
import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRight } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { SyncBadge } from "@/components/sync/sync-badge";
import { TransferStatusBadge } from "@/components/transfers/transfer-status";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InsufficientStockError } from "@/db/repositories/movements";
import { cancelTransfer, dispatchTransfer, receiveTransfer, TransferStateError } from "@/db/repositories/transfers";
import { db } from "@/db/local-db";
import { useCan, useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { formatDateTime } from "@/lib/format";

type Step = "dispatch" | "receive" | "cancel";

export default function TransferDetail() {
  const { id } = useParams<{ id: string }>();
  const { id: userId } = useSession();
  const manage = useCan("stock");
  const { active, warehouses } = useActiveWarehouse();
  const t = useLiveQuery(() => db.transfers.get(id), [id]);
  const [step, setStep] = useState<Step | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (t === undefined) return <TransferDetailSkeleton />;
  if (!t) return <p className="text-muted">This transfer isn&apos;t on this device. Go back to Transfers and pick another.</p>;

  const name = (wid: string) => warehouses.find((w) => w.id === wid)?.name ?? "Unknown warehouse";
  const units = t.lines.reduce((n, l) => n + l.quantity, 0);
  const atSource = active?.id === t.sourceId;
  const atDestination = active?.id === t.destinationId;

  async function run() {
    if (!step) return;
    setBusy(true);
    setError("");
    try {
      if (step === "dispatch") await dispatchTransfer(id, userId);
      else if (step === "receive") await receiveTransfer(id, userId);
      else await cancelTransfer(id);
      setStep(null);
    } catch (e) {
      setError(e instanceof InsufficientStockError || e instanceof TransferStateError ? e.message : "Couldn't save on this device. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const events = [
    ["Created", t.createdAt, t.createdBy],
    ...(t.dispatchedAt ? [["Dispatched", t.dispatchedAt, t.dispatchedBy]] : []),
    ...(t.receivedAt ? [["Received", t.receivedAt, t.receivedBy]] : []),
    ...(t.cancelledAt ? [["Cancelled", t.cancelledAt, undefined]] : []),
  ] as [string, number, string | undefined][];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHero back={<BackLink href="/transfers">Transfers</BackLink>} title={t.number} subtitle={<span className="flex items-center gap-2 text-lg font-medium">{name(t.sourceId)}<ArrowRight aria-label="to" className="size-5" />{name(t.destinationId)}</span>}>
        <div className="flex flex-wrap items-center gap-3">
          <TransferStatusBadge status={t.status} />
          {t.sync !== "synced" && <SyncBadge state={t.sync} />}
        </div>
      </PageHero>

      {t.sync !== "synced" && (
        <p role="status" className="card p-3 text-sm">
          Saved on this device. {t.status === "dispatched" ? name(t.destinationId) : "The other warehouse"} will see this once it syncs.
        </p>
      )}

      {t.status === "dispatched" && (
        <p className="rounded-lg border border-terracotta/40 bg-surface p-3 text-sm font-medium">{units} {units === 1 ? "unit" : "units"} in transit. Not counted in either warehouse until {name(t.destinationId)} confirms receipt.</p>
      )}

      <section aria-labelledby="lines">
        <h2 id="lines" className="pb-2 text-lg font-bold">Products</h2>
        <ul className="divide-y divide-border card">
          {t.lines.map((l) => (
            <li key={l.productId} className="flex items-center justify-between gap-3 p-4">
              <span><span className="block font-medium">{l.name}</span><span className="block text-sm text-muted">{l.sku}</span></span>
              <span className="text-xl font-extrabold tabular-nums">{l.quantity}</span>
            </li>
          ))}
        </ul>
      </section>

      {(t.status === "draft" || t.status === "dispatched") && (
        <section aria-labelledby="actions" className="space-y-3">
          <h2 id="actions" className="sr-only">Actions</h2>
          {manage && t.status === "draft" && (
            <div className="flex flex-wrap gap-3">
              <Button size="lg" disabled={!atSource} onClick={() => { setError(""); setStep("dispatch"); }}>Dispatch</Button>
              <Button size="lg" variant="secondary" onClick={() => { setError(""); setStep("cancel"); }}>Cancel draft</Button>
            </div>
          )}
          {manage && t.status === "draft" && !atSource && <p className="text-sm text-muted">Switch the active warehouse to {name(t.sourceId)} to dispatch.</p>}
          {t.status === "dispatched" && (
            <>
              <Button size="lg" disabled={!atDestination} onClick={() => { setError(""); setStep("receive"); }}>Receive</Button>
              {!atDestination && <p className="text-sm text-muted">Switch the active warehouse to {name(t.destinationId)} to receive.</p>}
              <p className="text-sm text-muted">Counted short? Receive it, then record the difference as an adjustment in Inventory.</p>
            </>
          )}
        </section>
      )}

      <section aria-labelledby="history">
        <h2 id="history" className="pb-2 text-lg font-bold">History</h2>
        <ol className="divide-y divide-border card">
          {events.map(([label, at, by]) => (
            <li key={label} className="flex justify-between gap-3 p-4"><span className="font-medium">{label}</span><span className="text-sm text-muted">{formatDateTime(at)}{by ? ` · ${by === userId ? "You" : by}` : ""}</span></li>
          ))}
        </ol>
      </section>

      <ConfirmDialog
        open={step === "dispatch"} title={`Dispatch ${units} ${units === 1 ? "unit" : "units"}?`} confirmLabel="Dispatch" busy={busy} error={error} onConfirm={() => void run()} onClose={() => setStep(null)}>
        <p>Stock leaves <strong>{name(t.sourceId)}</strong> now and stays in transit until <strong>{name(t.destinationId)}</strong> confirms receipt.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={step === "receive"} title={`Receive ${units} ${units === 1 ? "unit" : "units"}?`} confirmLabel="Confirm receipt" busy={busy} error={error} onConfirm={() => void run()} onClose={() => setStep(null)}>
        <p>Confirm that <strong>{name(t.destinationId)}</strong> received everything on this transfer. The stock is added to {name(t.destinationId)}.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={step === "cancel"} title="Cancel this draft?" confirmLabel="Cancel draft" tone="danger" busy={busy} error={error} onConfirm={() => void run()} onClose={() => setStep(null)}>
        <p>No stock has moved. The draft stays in the list marked Cancelled.</p>
      </ConfirmDialog>
    </div>
  );
}
