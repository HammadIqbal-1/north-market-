import { db } from "@/db/local-db";
import type { Bill, ReturnReason, SalesReturn } from "@/types/inventory";
import { applyMovement } from "./movements";

export class ReturnTooManyError extends Error {
  constructor(public product: string, public remaining: number) {
    super(remaining === 0 ? `${product} has already been returned in full.` : `Only ${remaining} of ${product} can still be returned.`);
  }
}

export interface ReturnInput {
  bill: Bill;
  lines: { productId: string; quantity: number }[];
  reason: ReturnReason;
  /** false = faulty goods: refund is recorded, stock is not touched. */
  restock: boolean;
  userId: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Every sale a scanned or typed number could belong to, newest first. Spaces and case are ignored; purchase bills are not returnable.
 * Numbers are only unique per device and warehouse, so two computers can issue the same one: the caller must let the user choose.
 */
export async function findSalesByNumber(code: string): Promise<Bill[]> {
  const c = code.trim();
  if (!c) return [];
  const lc = c.toLowerCase(); // the official number, or the temporary label an offline receipt was printed with
  const bills = await db.bills.filter((b) => b.billNo.toLowerCase() === lc || b.clientNo?.toLowerCase() === lc).toArray();
  return bills.filter((b) => b.kind === "sale").sort((a, b) => b.clientCreatedAt - a.clientCreatedAt);
}

/** `warehouseIds` limits the view to the warehouses a person works in; leave it out to see everything (owners). */
const inScope = (warehouseIds?: string[]) => (r: SalesReturn) => !warehouseIds || warehouseIds.includes(r.warehouseId);

export async function recentReturns(warehouseIds?: string[], limit = 5): Promise<SalesReturn[]> {
  return (await db.returns.toArray()).filter(inScope(warehouseIds)).sort((a, b) => b.clientCreatedAt - a.clientCreatedAt).slice(0, limit);
}

/** The numbers on the Returns header: today's count, refunds and restocked pieces, and the running total. */
export async function returnStatsToday(warehouseIds?: string[]) {
  const from = new Date().setHours(0, 0, 0, 0);
  const all = (await db.returns.toArray()).filter(inScope(warehouseIds));
  const day = all.filter((r) => r.clientCreatedAt >= from);
  return {
    today: day.length,
    refunded: day.reduce((n, r) => n + r.total, 0),
    pieces: day.filter((r) => r.restock).reduce((n, r) => n + r.lines.reduce((m, l) => m + l.quantity, 0), 0),
    all: all.length,
  };
}

/** Pieces already returned per product on this bill, restocked or not. */
export async function returnedQuantities(billId: string): Promise<Map<string, number>> {
  const done = new Map<string, number>();
  for (const r of await db.returns.where("billId").equals(billId).toArray())
    for (const l of r.lines) done.set(l.productId, (done.get(l.productId) ?? 0) + l.quantity);
  return done;
}

/**
 * Records a return. The return document, a stock-in movement per line (when restocking), the balances and ONE
 * outbox entry commit together or not at all. Remaining quantity is re-read inside the transaction, never trusted from the screen.
 */
export async function recordReturn({ bill, lines, reason, restock, userId }: ReturnInput): Promise<SalesReturn> {
  if (lines.length === 0) throw new RangeError("Choose at least one item to return.");
  if (lines.some((l) => !Number.isInteger(l.quantity) || l.quantity <= 0)) throw new RangeError("Return a whole number of pieces, at least 1.");

  return db.transaction("rw", [db.returns, db.movements, db.stock, db.outbox, db.meta], async () => {
    const done = await returnedQuantities(bill.id);
    const returned = lines.map((l) => {
      const sold = bill.lines.find((b) => b.productId === l.productId);
      if (!sold) throw new Error("That item is not on this bill.");
      const remaining = sold.quantity - (done.get(l.productId) ?? 0);
      if (l.quantity > remaining) throw new ReturnTooManyError(sold.name, remaining);
      return { ...sold, quantity: l.quantity };
    });

    // Temporary label; the server assigns the official return number when it syncs.
    const id = crypto.randomUUID();
    const returnNo = `R-NEW-${id.slice(0, 6).toUpperCase()}`;
    if (restock)
      for (const [i, l] of returned.entries())
        await applyMovement({ productId: l.productId, warehouseId: bill.warehouseId, type: "return", quantityDelta: l.quantity, reference: returnNo, userId, transactionId: `${id}:${i}` }, false);

    const now = Date.now();
    const ret: SalesReturn = {
      id, returnNo, billId: bill.id, billNo: bill.billNo, warehouseId: bill.warehouseId, lines: returned,
      total: round2(returned.reduce((n, l) => n + l.quantity * l.unitPrice, 0)), reason, restock, createdBy: userId, clientCreatedAt: now, sync: "pending",
    };
    await db.returns.add(ret);
    await db.outbox.add({ transactionId: ret.id, kind: "return", payload: ret, state: "pending", attempts: 0, nextAttemptAt: now, createdAt: now });
    return ret;
  });
}
