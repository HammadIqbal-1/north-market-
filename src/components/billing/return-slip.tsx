"use client";

import Image from "next/image";
import { BillBarcode } from "@/components/billing/receipt";
import { formatDate, formatMoney, formatTime } from "@/lib/format";
import type { SalesReturn } from "@/types/inventory";

const rule = "border-t border-dashed border-black/50";
const REASON = { changed_mind: "Changed their mind", faulty: "Faulty", wrong_item: "Wrong item", other: "Other" } as const;

/** 80 mm refund slip. Prints through the same #receipt rule as a sales receipt. */
export function ReturnSlip({ ret, servedBy }: { ret: SalesReturn; servedBy: string }) {
  return (
    <article id="receipt" className="mx-auto w-full max-w-[22rem] rounded-lg border border-border bg-white px-5 py-6 text-[13px] leading-snug text-black shadow-sm print:max-w-none print:border-0 print:p-0 print:shadow-none">
      <Image src="/brand/north-stamp-black.svg" alt="The North Stock" width={600} height={600} priority className="mx-auto size-20" />
      <div className="mt-3 text-center">
        <p className="text-[11px] tracking-widest uppercase">Return slip</p>
        <p className="text-2xl font-extrabold tracking-tight tabular-nums">{ret.returnNo}</p>
        <p className="mt-1 text-[11px]">{formatDate(ret.clientCreatedAt)} · {formatTime(ret.clientCreatedAt)}</p>
        <p className="text-[11px] text-black/70">Against bill {ret.billNo} · served by {servedBy}</p>
        {ret.decidedAt && <p className="text-[11px] text-black/70">Approved {formatDate(ret.decidedAt)} · {formatTime(ret.decidedAt)} by {ret.decidedByName ?? "an admin"}</p>}
      </div>
      <ul className={`mt-3 space-y-2 pt-3 ${rule}`}>
        {ret.lines.map((l) => (
          <li key={l.productId}>
            <p className="font-semibold">{l.name}</p>
            <p className="flex justify-between gap-2 text-[11px] tabular-nums">
              <span>{l.quantity} × {formatMoney(l.unitPrice)} <span className="text-black/60">· {l.sku}</span></span>
              <span className="font-semibold">{formatMoney(l.quantity * l.unitPrice)}</span>
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-baseline justify-between border-t-2 border-black pt-2 text-2xl font-extrabold tracking-tight">
        <span>Refund</span><span className="tabular-nums">{formatMoney(ret.total)}</span>
      </p>
      <p className="mt-2 text-[11px] text-black/70">Reason: {REASON[ret.reason]}{ret.restock ? "" : " · not restocked"}</p>
      <div className="-mx-5 mt-4 print:mx-0"><BillBarcode text={ret.returnNo} /><p className="mt-1 text-center text-[11px] tracking-[0.2em] tabular-nums">{ret.returnNo}</p></div>
    </article>
  );
}
