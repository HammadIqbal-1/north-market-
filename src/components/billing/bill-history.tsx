"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Search } from "lucide-react";
import { useState } from "react";
import { SyncBadge } from "@/components/sync/sync-badge";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Pager, usePaged } from "@/components/ui/pager";
import { db } from "@/db/local-db";
import { formatDateTime, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isApproved, type Bill, type BillKind } from "@/types/inventory";

/** Every bill of one kind for the warehouse, newest first, 10 per page. Tap a bill to open its receipt. */
export function BillHistory({ kind, warehouseId, userId, allBills, onOpen, onClose }: {
  kind: BillKind; warehouseId?: string; userId: string; allBills: boolean; onOpen: (b: Bill) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [day, setDay] = useState("");
  const data = useLiveQuery(async () => {
    const bills = await db.bills.where("[kind+clientCreatedAt]").between([kind, 0], [kind, Infinity]).reverse().filter((b) => b.warehouseId === warehouseId && (allBills || b.createdBy === userId)).toArray();
    const returned = new Set((await db.returns.toArray()).filter(isApproved).map((r) => r.billId));
    return { bills, returned };
  }, [kind, warehouseId, allBills, userId]);

  const q = query.trim().toLowerCase();
  const shown = data?.bills.filter((b) => (!q || b.billNo.toLowerCase().includes(q) || !!b.customerName?.toLowerCase().includes(q)) && (!day || new Date(b.clientCreatedAt).toLocaleDateString("en-CA") === day));
  const { items, pager } = usePaged(shown, q + day);

  return (
    <div className="mx-auto max-w-3xl">
      <Button variant="secondary" onClick={onClose}><ArrowLeft aria-hidden className="size-5" />Back</Button>
      <h1 className="mt-4 text-2xl font-extrabold">{kind === "sale" ? "Sales" : "Purchases"} history</h1>

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="relative block">
          <span className="sr-only">Search by bill number or customer</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by bill number or customer" className={cn(inputClass, "mt-0 pl-11")} />
        </label>
        <label className="block">
          <span className="sr-only">Show one day</span>
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={cn(inputClass, "mt-0")} />
        </label>
      </div>

      {!shown ? null : shown.length === 0 ? (
        <p className="mt-8 text-muted">{q || day ? "No bills match." : "No bills yet on this device."}</p>
      ) : (
        <ul className="mt-4 divide-y divide-border overflow-hidden card">
          {items?.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => onOpen(b)} className="flex min-h-16 w-full items-center justify-between gap-3 p-4 text-left hover:bg-sand/50">
                <span>
                  <span className="block font-semibold">{b.billNo}{data?.returned.has(b.id) && <span className="ml-2 rounded-full bg-maple/10 px-2 py-0.5 text-xs font-semibold text-maple">Returned</span>}</span>
                  <span className="block text-sm text-muted">{b.customerName && `${b.customerName} · `}{formatDateTime(b.clientCreatedAt)} · {b.lines.reduce((n, l) => n + l.quantity, 0)} items</span>
                </span>
                <span className="text-right"><span className="block font-semibold tabular-nums">{formatMoney(b.total)}</span><SyncBadge state={b.sync} className="text-xs" /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Pager {...pager} />
    </div>
  );
}
