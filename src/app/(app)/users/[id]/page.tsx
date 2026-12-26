"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Receipt } from "@/components/billing/receipt";
import { SyncBadge } from "@/components/sync/sync-badge";
import { BackLink } from "@/components/ui/back-link";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PageHero } from "@/components/ui/page-hero";
import { Pager, usePaged } from "@/components/ui/pager";
import { TransferDetailSkeleton } from "@/components/ui/route-skeletons";
import { Segmented } from "@/components/ui/segmented";
import { db } from "@/db/local-db";
import { useSession } from "@/features/auth/session";
import { formatDateTime, formatMoney } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/permissions/permissions";
import { isApproved, type Bill } from "@/types/inventory";

const DAY = 86_400_000;
const RANGES = [["1", "Today"], ["7", "7 days"], ["30", "30 days"]] as const;
type Range = (typeof RANGES)[number][0];

/** One person's sales, purchases and returns. Owners only. */
export default function UserDetail() {
  const { id } = useParams<{ id: string }>();
  const me = useSession();
  const [range, setRange] = useState<Range>("30");
  const [open, setOpen] = useState<Bill | null>(null);
  const data = useLiveQuery(async () => {
    const [user, bills, warehouses] = await Promise.all([db.users.get(id), db.bills.filter((b) => b.createdBy === id).toArray(), db.warehouses.toArray()]);
    const mine = new Set(bills.filter((b) => b.kind === "sale").map((b) => b.id));
    const returns = (await db.returns.toArray()).filter((r) => isApproved(r) && mine.has(r.billId));
    return { user, bills: bills.sort((a, b) => b.clientCreatedAt - a.clientCreatedAt), warehouses, returns };
  }, [id]);

  const from = new Date().setHours(0, 0, 0, 0) - (Number(range) - 1) * DAY;
  const inRange = data?.bills.filter((b) => b.clientCreatedAt >= from);
  const { items, pager } = usePaged(inRange, range);

  if (me.role !== "owner") return <p className="mt-8 text-muted">Only owners can see this page.</p>;
  if (!data) return <TransferDetailSkeleton />;
  if (!data.user) return <p className="mt-8 text-muted">This person isn&apos;t on this device. <Link href="/users" className="underline">Back to users</Link></p>;

  const { user } = data;
  const sum = (kind: Bill["kind"]) => (inRange ?? []).filter((b) => b.kind === kind).reduce((t, b) => ({ n: t.n + 1, total: t.total + b.total }), { n: 0, total: 0 });
  const sales = sum("sale"), purchases = sum("purchase");
  const refunds = data.returns.filter((r) => r.clientCreatedAt >= from).reduce((n, r) => n + r.total, 0);
  const wh = (wid: string) => data.warehouses.find((w) => w.id === wid)?.name ?? "Removed warehouse";

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title={user.name} subtitle={`${ROLE_LABEL[user.role]} · ${user.email ?? user.username} · ${user.role === "owner" ? "All warehouses" : user.warehouseIds.map(wh).join(", ")}`}
        back={<BackLink href="/users">Users</BackLink>}
        stats={[["Sales", formatMoney(sales.total)], ["Bills sold", String(sales.n)], ["Purchases", formatMoney(purchases.total)], ["Refunds on their sales", formatMoney(refunds)]]} />

      <div className="mt-5"><Segmented label="Period" value={range} onChange={setRange} options={RANGES.map(([k, l]) => [k, l])} /></div>

      <h2 className="mt-6 pb-2 text-lg font-bold">Bills <span className="text-sm font-normal text-muted">{inRange?.length ?? 0}</span></h2>
      {inRange?.length === 0 ? (
        <p className="text-muted">No bills in this period.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden card">
          {items?.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => setOpen(b)} className="flex min-h-16 w-full items-center justify-between gap-3 p-4 text-left hover:bg-sand/50">
                <span>
                  <span className="block font-semibold">{b.billNo} <span className="text-sm font-normal text-muted">· {b.kind === "sale" ? "Sale" : "Purchase"}</span></span>
                  <span className="block text-sm text-muted">{formatDateTime(b.clientCreatedAt)} · {wh(b.warehouseId)}</span>
                </span>
                <span className="text-right"><span className="block font-semibold tabular-nums">{formatMoney(b.total)}</span><SyncBadge state={b.sync} className="text-xs" /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Pager {...pager} />

      <ConfirmDialog open={open !== null} title={open?.billNo ?? "Bill"} confirmLabel="Print" onConfirm={() => window.print()} onClose={() => setOpen(null)}>
        {open && <Receipt bill={open} servedBy={user.name} />}
      </ConfirmDialog>
    </div>
  );
}
