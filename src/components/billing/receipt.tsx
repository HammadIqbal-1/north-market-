import Image from "next/image";
import { SyncBadge } from "@/components/sync/sync-badge";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Bill } from "@/types/inventory";

/** On screen it's a card; when printing, only #receipt is shown (see globals.css) at 80 mm receipt width. */
export function Receipt({ bill, warehouseName, servedBy }: { bill: Bill; warehouseName?: string; servedBy: string }) {
  return (
    <article id="receipt" className="mx-auto w-full max-w-[80mm] rounded-lg border border-border bg-white p-5 text-sm text-black">
      <Image src="/brand/north-primary.svg" alt="North Smart Houses" width={536} height={208} className="mx-auto h-auto w-40" />
      <p className="mt-2 text-center font-semibold">{bill.kind === "sale" ? "Sales receipt" : "Purchase receipt"}</p>
      <dl className="mt-3 space-y-0.5 text-xs">
        {[["Bill no.", bill.billNo], ["Date", formatDateTime(bill.clientCreatedAt)], ["Warehouse", warehouseName ?? "—"], ["Served by", servedBy]].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2"><dt>{k}</dt><dd className="font-medium">{v}</dd></div>
        ))}
      </dl>
      <table className="mt-3 w-full border-y border-black/30 text-xs">
        <thead><tr className="text-left"><th className="py-1.5 font-semibold">Item</th><th className="py-1.5 text-right font-semibold">Qty</th><th className="py-1.5 text-right font-semibold">Amount</th></tr></thead>
        <tbody>
          {bill.lines.map((l) => (
            <tr key={l.productId} className="align-top">
              <td className="py-1">{l.name}<span className="block text-black/60">{l.sku} · {formatMoney(l.unitPrice)}</span></td>
              <td className="py-1 text-right tabular-nums">{l.quantity}</td>
              <td className="py-1 text-right tabular-nums">{formatMoney(l.quantity * l.unitPrice)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 flex justify-between text-base font-extrabold"><span>Total</span><span className="tabular-nums">{formatMoney(bill.total)}</span></p>
      <p className="mt-3 text-center text-xs">Thank you.</p>
      <p className="mt-2 text-center print:hidden"><SyncBadge state={bill.sync} /></p>
    </article>
  );
}
