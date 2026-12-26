"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { refundReview } from "@/db/repositories/returns";
import { formatDateTime, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SalesReturn } from "@/types/inventory";

export const REASON_LABEL = { changed_mind: "Changed their mind", faulty: "Faulty", wrong_item: "Wrong item", other: "Other" } as const;

/** "Dec 26, 2026, 3:11 a.m. by Sam". Answers given before the name was kept just say "an admin". */
export const decidedLine = (ret: SalesReturn) => `${formatDateTime(ret.decidedAt!)} by ${ret.decidedByName ?? "an admin"}`;

/** A return and the whole bill behind it, with what is coming back marked and, once answered, who decided and when. */
export function ReturnDetails({ ret, askedBy }: { ret: SalesReturn; askedBy: string }) {
  const data = useLiveQuery(() => refundReview(ret), [ret.id]);
  if (!data) return <p className="text-muted">Loading the bill…</p>;
  const { bill, warehouse, before } = data;
  const back = new Map(ret.lines.map((l) => [l.productId, l.quantity]));
  const lines = bill?.lines ?? ret.lines;
  const facts = [
    ["Bill", bill?.clientNo && bill.clientNo !== bill.billNo ? `${ret.billNo} (receipt ${bill.clientNo})` : ret.billNo],
    ["Sold", bill ? formatDateTime(bill.clientCreatedAt) : "Not on this device yet"],
    ["Customer", bill?.customerName ?? "Walk-in customer"],
    ["Warehouse", warehouse ?? "Unknown"],
    ["Asked by", `${askedBy}, ${formatDateTime(ret.clientCreatedAt)}`],
    ["Reason", REASON_LABEL[ret.reason]],
    ...(ret.decidedAt ? [[ret.status === "rejected" ? "Rejected" : "Approved", decidedLine(ret)]] : []),
  ];
  return (
    <div className="space-y-4">
      {ret.decidedAt && (
        <p className={cn("rounded-lg p-3 font-bold", ret.status === "rejected" ? "bg-maple/10 text-maple" : "bg-sand text-success")}>
          {ret.status === "rejected" ? "Rejected. Don't give the money." : `Approved. Give the customer ${formatMoney(ret.total)}.`}
        </p>
      )}
      {ret.decisionNote && <p className="rounded-lg bg-sand p-3 text-sm"><b>Admin&apos;s note:</b> {ret.decisionNote}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>
        ))}
      </dl>
      {!bill && <p className="text-sm text-maple">The full bill hasn&apos;t reached this device yet, so only the returned items are shown.</p>}
      <ul className="card divide-y divide-border overflow-hidden">
        {lines.map((l) => {
          const returning = back.get(l.productId);
          const earlier = before.get(l.productId);
          return (
            <li key={l.productId} className={returning ? "bg-maple/10 p-3" : "p-3"}>
              <p className="flex justify-between gap-3 font-semibold"><span>{l.name}</span><span className="tabular-nums">{formatMoney(l.quantity * l.unitPrice)}</span></p>
              <p className="text-sm text-muted tabular-nums">{l.sku} · {bill ? "sold" : "returning"} {l.quantity} × {formatMoney(l.unitPrice)}</p>
              {bill && returning && <p className="text-sm font-semibold text-maple">Returning {returning}</p>}
              {earlier && <p className="text-sm text-muted">{earlier} refunded in other returns</p>}
            </li>
          );
        })}
      </ul>
      <div className="space-y-1">
        {bill && <p className="flex justify-between text-sm"><span className="text-muted">Bill total</span><span className="tabular-nums">{formatMoney(bill.total)}</span></p>}
        <p className="flex items-baseline justify-between"><span className="font-semibold">{ret.status === "approved" ? "Refunded" : ret.status === "rejected" ? "Asked for" : "To refund"}</span><span className="text-2xl font-extrabold tabular-nums">{formatMoney(ret.total)}</span></p>
        <p className="text-sm text-muted">{!ret.restock ? "Faulty: stock does not change." : ret.status === "requested" ? "If approved, the pieces go back into stock." : ret.status === "rejected" ? "Stock did not change." : "The pieces went back into stock."}</p>
      </div>
    </div>
  );
}
