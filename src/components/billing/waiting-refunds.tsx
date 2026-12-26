"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { inputClass } from "@/components/ui/field";
import { REASON_LABEL, ReturnDetails } from "@/components/billing/return-details";
import { decideReturn, waitingReturns } from "@/db/repositories/returns";
import { listUsers } from "@/db/repositories/users";
import { formatDateTime, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SalesReturn } from "@/types/inventory";

/** The admin's queue of refund requests. "Review" opens the whole bill; approving or rejecting needs a connection. */
export function WaitingRefunds() {
  const waiting = useLiveQuery(() => waitingReturns(), []);
  const users = useLiveQuery(() => listUsers(), []);
  const [pick, setPick] = useState<SalesReturn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  if (!waiting?.length && !pick) return null;
  const who = (id: string) => users?.find((u) => u.id === id)?.name ?? "Staff";
  const close = () => { setPick(null); setError(""); setNote(""); };

  async function decide(decision: "approve" | "reject") {
    if (!pick) return;
    setBusy(true);
    setError("");
    try {
      await decideReturn(pick.id, decision, note);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Waiting for approval">
      <ul className="card divide-y divide-border overflow-hidden">
        {waiting?.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="font-semibold">{who(r.createdBy)} · <span className="tabular-nums">{formatMoney(r.total)}</span></p>
              <p className="text-sm text-muted">Bill {r.billNo} · {formatDateTime(r.clientCreatedAt)} · {REASON_LABEL[r.reason]}{r.restock ? "" : " · not restocked"}</p>
              <p className="text-sm">{r.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")}</p>
            </div>
            <Button onClick={() => setPick(r)}>Review</Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog wide open={pick !== null} title="Refund request" confirmLabel="Approve" busy={busy} error={error} onConfirm={() => void decide("approve")} other={{ label: "Reject", onClick: () => void decide("reject") }} onClose={close}>
        {pick && <ReturnDetails ret={pick} askedBy={who(pick.createdBy)} />}
        <label className="mt-4 block text-sm font-medium">Note to the salesman (optional)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="For example: check the box is unopened first" className={cn(inputClass, "h-auto py-2")} />
        </label>
      </ConfirmDialog>
    </section>
  );
}
