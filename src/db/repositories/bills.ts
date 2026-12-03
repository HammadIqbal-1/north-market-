import { db } from "@/db/local-db";
import type { Bill, BillKind } from "@/types/inventory";
import { applyMovement, InsufficientStockError } from "./movements";

export interface BillInput {
  kind: BillKind;
  warehouse: { id: string; code: string };
  lines: { productId: string; quantity: number }[];
  userId: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Completes a sale (stock out) or purchase (stock in) bill. The bill, one movement per line,
 * the balances and ONE outbox entry (the bill is the synced unit) commit together or not at all.
 */
export async function recordBill({ kind, warehouse, lines, userId }: BillInput): Promise<Bill> {
  if (lines.length === 0) throw new RangeError("Add at least one product to the bill.");

  return db.transaction("rw", [db.bills, db.movements, db.stock, db.outbox, db.meta, db.products], async () => {
    const products = await db.products.bulkGet(lines.map((l) => l.productId));
    const billLines = lines.map((l, i) => {
      const p = products[i];
      if (!p) throw new Error("A product on this bill is no longer in the catalogue.");
      return { productId: p.id, name: p.name, sku: p.sku, quantity: l.quantity, unitPrice: kind === "sale" ? p.sellingPrice : p.purchasePrice };
    });

    // ponytail: bill numbers are unique per device+warehouse; the server may renumber. IDs (UUID) are the real key.
    const seqKey = `seq:${kind}:${warehouse.id}`;
    const seq = (((await db.meta.get(seqKey))?.value as number | undefined) ?? 0) + 1;
    await db.meta.put({ key: seqKey, value: seq });
    const billNo = `${kind === "sale" ? "S" : "P"}-${warehouse.code}-${String(seq).padStart(4, "0")}`;

    for (const l of billLines) {
      try {
        await applyMovement(
          { productId: l.productId, warehouseId: warehouse.id, type: kind === "sale" ? "stock_out" : "stock_in", quantityDelta: kind === "sale" ? -l.quantity : l.quantity, reference: billNo, userId },
          false,
        );
      } catch (e) {
        throw e instanceof InsufficientStockError ? new InsufficientStockError(e.available, l.name) : e;
      }
    }

    const now = Date.now();
    const bill: Bill = {
      id: crypto.randomUUID(), kind, billNo, warehouseId: warehouse.id, lines: billLines,
      total: round2(billLines.reduce((n, l) => n + l.quantity * l.unitPrice, 0)),
      createdBy: userId, clientCreatedAt: now, sync: "pending",
    };
    await db.bills.add(bill);
    await db.outbox.add({ transactionId: bill.id, kind: "bill", payload: bill, state: "pending", attempts: 0, nextAttemptAt: now, createdAt: now });
    return bill;
  });
}
