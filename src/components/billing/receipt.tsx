"use client";

import Image from "next/image";
import { usePref } from "@/features/settings/prefs";
import { code128Modules } from "@/lib/code128";
import { formatDate, formatMoney, formatTime } from "@/lib/format";
import type { Bill } from "@/types/inventory";

const rule = "border-t border-dashed border-black/50";

/**
 * Scannable bill number. 10 empty modules on each side are the quiet zone scanners need.
 * Every module is a whole number of device pixels (2 CSS px on screen, 3 dots at 203 dpi on a thermal slip): a barcode
 * stretched to fit its card gets bars of 1 and 2 px that no reader can measure.
 */
export function BillBarcode({ text }: { text: string }) {
  const m = "0".repeat(10) + code128Modules(text) + "0".repeat(10);
  return (
    <svg viewBox={`0 0 ${m.length} 32`} shapeRendering="crispEdges" role="img" aria-label={`Barcode for ${text}`}
      style={{ "--n": m.length } as React.CSSProperties} className="mx-auto h-16 w-[calc(var(--n)*2px)] max-w-none print:w-[calc(var(--n)*0.375mm)]">
      {[...m].map((b, i) => b === "1" && <rect key={i} x={i} y={0} width={1} height={32} />)}
    </svg>
  );
}

/**
 * 80 mm till slip. On screen it is a paper-like card; when printing, only #receipt is shown (see globals.css).
 * Address, phone, tax number and footer come from Settings (per device, until the server holds them).
 */
export function Receipt({ bill, servedBy }: { bill: Bill; servedBy: string }) {
  const sale = bill.kind === "sale";
  const [address] = usePref("shopAddress");
  const [phone] = usePref("shopPhone");
  const [tax] = usePref("taxNumber");
  const [footer] = usePref("receiptFooter");
  const shop = [address, phone, tax && `Tax no. ${tax}`].filter(Boolean);
  return (
    <article id="receipt" className="mx-auto w-full max-w-[22rem] rounded-lg border border-border bg-white px-5 py-6 text-[13px] leading-snug text-black shadow-sm print:shadow-none">
      <Image src="/brand/north-stamp-black.svg" alt="The North Stock" width={600} height={600} priority className="mx-auto size-24" />

      {shop.length > 0 && (
        <p className="mt-2 text-center text-[11px] leading-snug whitespace-pre-line text-black/70">{shop.join("\n")}</p>
      )}

      <div className="mt-3 text-center">
        <p className="text-[11px] tracking-widest uppercase">{sale ? "Sales receipt" : "Purchase receipt"}</p>
        <p className="text-2xl font-extrabold tracking-tight tabular-nums">{bill.billNo}</p>
        <p className="mt-1 text-[11px]">{formatDate(bill.clientCreatedAt)} · {formatTime(bill.clientCreatedAt)}</p>
        {bill.customerName && <p className="text-[12px] font-semibold">Customer: {bill.customerName}</p>}
        <p className="text-[11px] text-black/70">Served by {servedBy}</p>
      </div>

      <ul className={`mt-3 space-y-2 pt-3 ${rule}`}>
        {bill.lines.map((l) => (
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
        <span>Total</span><span className="tabular-nums">{formatMoney(bill.total)}</span>
      </p>

      <div className="-mx-5 mt-4 print:mx-0">
        <BillBarcode text={bill.billNo} />
        <p className="mt-1 text-center text-[11px] tracking-[0.2em] tabular-nums">{bill.billNo}</p>
      </div>
      <p className="mt-3 text-center text-[11px]">{sale ? footer || "Thank you for shopping with us." : "Stock received into this warehouse."}</p>
    </article>
  );
}
