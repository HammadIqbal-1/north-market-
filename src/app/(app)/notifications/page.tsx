"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CircleCheck, CircleX } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { decidedLine, ReturnDetails } from "@/components/billing/return-details";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PageHero } from "@/components/ui/page-hero";
import { Pager, usePaged } from "@/components/ui/pager";
import { answeredRequests, answersSeenAt, markAnswersSeen } from "@/db/repositories/returns";
import { useSession } from "@/features/auth/session";
import { formatMoney } from "@/lib/format";
import type { SalesReturn } from "@/types/inventory";

/** A salesman's answers from the admin. Opening the page marks them read; the ones that were new stay marked until you leave. */
export default function Notifications() {
  const { id, name } = useSession();
  const [open, setOpen] = useState<SalesReturn | null>(null);
  const answers = useLiveQuery(() => answeredRequests(id), [id]);
  const [seenBefore, setSeenBefore] = useState<number | null>(null);
  useEffect(() => { void answersSeenAt(id).then(setSeenBefore); }, [id]);
  useEffect(() => {
    if (seenBefore !== null && answers?.length) void markAnswersSeen(id, answers[0].decidedAt!);
  }, [id, seenBefore, answers]);
  const { items, pager } = usePaged(answers);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHero title="Notifications" subtitle="Answers to your refund requests." />
      {answers?.length === 0 && <p className="mt-5 text-muted">Nothing yet. When an admin answers a refund request, it shows here.</p>}
      {items && items.length > 0 && (
        <ul className="mt-5 card divide-y divide-border overflow-hidden">
          {items.map((r) => {
            const ok = r.status === "approved";
            const Icon = ok ? CircleCheck : CircleX;
            const fresh = seenBefore !== null && r.decidedAt! > seenBefore;
            return (
              <li key={r.id} className={fresh ? "flex gap-3 bg-sand/60 p-4" : "flex gap-3 p-4"}>
                <Icon aria-hidden className={ok ? "mt-0.5 size-6 shrink-0 text-success" : "mt-0.5 size-6 shrink-0 text-maple"} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{ok ? `Approved: give the customer ${formatMoney(r.total)}` : `Rejected: don't give ${formatMoney(r.total)}`}{fresh && <span className="ml-2 rounded-full bg-maple px-2 py-0.5 text-xs font-bold text-white">New</span>}</p>
                  <p className="text-sm text-muted">Bill {r.billNo} · {r.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")}</p>
                  {r.decisionNote && <p className="mt-1 text-sm"><b>Admin&apos;s note:</b> {r.decisionNote}</p>}
                  <p className="mt-1 text-sm text-muted">{ok ? "Approved" : "Rejected"} {decidedLine(r)}</p>
                  <button type="button" onClick={() => setOpen(r)} className="mt-1 min-h-11 text-sm font-semibold underline">View full details</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pager {...pager} />
      <ConfirmDialog wide open={open !== null} title={open ? `Return ${open.returnNo}` : "Return"} onClose={() => setOpen(null)}>
        {open && <ReturnDetails ret={open} askedBy={name} />}
        {open?.status === "approved" && <p className="mt-3 text-sm"><Link href="/returns" className="font-semibold underline">Open Returns</Link> to print the slip.</p>}
      </ConfirmDialog>
    </div>
  );
}
