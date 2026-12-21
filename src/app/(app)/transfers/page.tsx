"use client";

import { TransferRowsSkeleton } from "@/components/ui/skeleton";
import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRight, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { SyncBadge } from "@/components/sync/sync-badge";
import { TransferStatusBadge } from "@/components/transfers/transfer-status";
import { ButtonLink } from "@/components/ui/button";
import { Pager, usePaged } from "@/components/ui/pager";
import { db } from "@/db/local-db";
import { useCan } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type Tab = "incoming" | "outgoing" | "all";

export default function Transfers() {
  const { active, warehouses } = useActiveWarehouse();
  const manage = useCan("stock"); // admins plan, send and cancel; a salesman only receives
  const [tab, setTab] = useState<Tab>("incoming");
  const transfers = useLiveQuery(() => db.transfers.orderBy("createdAt").reverse().toArray(), []);
  const name = (id: string) => warehouses.find((w) => w.id === id)?.name ?? "Unknown warehouse";

  const incoming = transfers?.filter((t) => t.destinationId === active?.id) ?? [];
  const outgoing = transfers?.filter((t) => t.sourceId === active?.id) ?? [];
  const toReceive = incoming.filter((t) => t.status === "dispatched").length;
  const rows = tab === "incoming" ? incoming : tab === "outgoing" ? outgoing : transfers;

  const { items, pager } = usePaged(rows, tab + active?.id);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title="Transfers" subtitle={active ? `Stock moving to and from ${active.name}.` : "Add a warehouse to get started."}
        actions={manage ? <ButtonLink href="/transfers/new" variant="light"><Plus aria-hidden className="size-5" />New transfer</ButtonLink> : undefined}
        stats={manage ? [["Waiting to receive", String(toReceive)], ["Incoming", String(incoming.length)], ["Outgoing", String(outgoing.length)], ["All transfers", String(transfers?.length ?? 0)]] : [["Waiting to receive", String(toReceive)], ["Received", String(incoming.length - toReceive)]]} />

      {toReceive > 0 && (
        <p role="status" className="mt-4 rounded-lg border border-terracotta/40 bg-surface p-3 text-sm font-medium">
          {toReceive} {toReceive === 1 ? "transfer is" : "transfers are"} on the way to {active?.name} and waiting to be received.
        </p>
      )}

      {manage && <div role="group" aria-label="Show transfers" className="mt-5 inline-flex gap-1 rounded-lg bg-sand p-1">
        {([["incoming", "Incoming", incoming.length], ["outgoing", "Outgoing", outgoing.length], ["all", "All", transfers?.length]] as const).map(([key, label, n]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
            className={cn("h-10 rounded-md px-4 text-sm font-semibold", tab === key ? "bg-ink text-sand" : "text-ink/70")}>
            {label}{n !== undefined && <span className="ml-1.5 tabular-nums opacity-70">{n}</span>}
          </button>
        ))}
      </div>}

      {rows === undefined ? (
        <TransferRowsSkeleton />
      ) : rows.length === 0 ? (
        <p className="mt-8 text-muted">{tab === "all" ? "No transfers yet. Start one to move stock between warehouses." : `No ${tab} transfers for ${active?.name ?? "this warehouse"}.`}</p>
      ) : (
        <ul className="mt-4 divide-y divide-border overflow-hidden card">
          {items?.map((t) => {
            const units = t.lines.reduce((n, l) => n + l.quantity, 0);
            return (
              <li key={t.id}>
                <Link href={`/transfers/${t.id}`} className="flex min-h-20 items-center justify-between gap-3 p-4 hover:bg-sand/50">
                  <span className="min-w-0">
                    <span className="block font-semibold">{t.number}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
                      <span className="truncate">{name(t.sourceId)}</span><ArrowRight aria-label="to" className="size-4 shrink-0" /><span className="truncate">{name(t.destinationId)}</span>
                    </span>
                    <span className="block text-sm text-muted">{units} {units === 1 ? "unit" : "units"} · {t.lines.length} {t.lines.length === 1 ? "product" : "products"} · {formatDateTime(t.createdAt)}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1.5">
                    <TransferStatusBadge status={t.status} />
                    {t.sync !== "synced" && <SyncBadge state={t.sync} className="text-xs" />}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pager {...pager} />
    </div>
  );
}
