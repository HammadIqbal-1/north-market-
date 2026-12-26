import { db } from "@/db/local-db";
import { syncNow } from "@/features/sync/engine";
import { decideReturnOnServer } from "@/lib/api/admin";
import { isApproved, type Bill, type ReturnReason, type SalesReturn } from "@/types/inventory";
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
  /** A salesman's return is only a request: nothing moves until an admin approves it. The server decides this again from the role. */
  needsApproval?: boolean;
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
  const day = all.filter((r) => r.clientCreatedAt >= from && isApproved(r));
  return {
    today: day.length,
    refunded: day.reduce((n, r) => n + r.total, 0),
    pieces: day.filter((r) => r.restock).reduce((n, r) => n + r.lines.reduce((m, l) => m + l.quantity, 0), 0),
    all: all.filter(isApproved).length,
  };
}

/** Refund requests no admin has answered yet, oldest first. */
export async function waitingReturns(): Promise<SalesReturn[]> {
  return (await db.returns.filter((r) => r.status === "requested").toArray()).sort((a, b) => a.clientCreatedAt - b.clientCreatedAt);
}

/** Everything an admin needs to judge a request: the bill, where it was sold, and pieces already refunded on it before this one. */
export async function refundReview(ret: SalesReturn) {
  const [bill, warehouse, others] = await Promise.all([db.bills.get(ret.billId), db.warehouses.get(ret.warehouseId), db.returns.where("billId").equals(ret.billId).toArray()]);
  const before = new Map<string, number>();
  for (const r of others) if (r.id !== ret.id && isApproved(r)) for (const l of r.lines) before.set(l.productId, (before.get(l.productId) ?? 0) + l.quantity);
  return { bill, warehouse: warehouse?.name, before };
}

/** Admins only, online only (it releases cash). The answer comes back to this device with the sync that follows. */
export async function decideReturn(id: string, decision: "approve" | "reject", note?: string) {
  try {
    await decideReturnOnServer(id, decision, note?.trim());
  } finally {
    await syncNow(); // also after a refusal: another admin may have answered first, so the list is out of date
  }
}

/** A salesman's notifications: their requests an admin has answered, newest answer first. Built from the synced returns, so they work offline. */
export async function answeredRequests(userId: string): Promise<SalesReturn[]> {
  return (await db.returns.filter((r) => r.createdBy === userId && r.decidedAt !== undefined).toArray()).sort((a, b) => b.decidedAt! - a.decidedAt!);
}
/** The newest answer already read on this device. It is the server's time, so a wrong device clock can't hide anything. */
export const SEEN_PREFIX = "answersSeenAt:"; // one per person, and kept when the device is wiped for an account switch
export const answersSeenAt = async (userId: string) => ((await db.meta.get(SEEN_PREFIX + userId))?.value as number | undefined) ?? 0;
export async function unreadAnswers(userId: string) {
  const seen = await answersSeenAt(userId);
  return (await answeredRequests(userId)).filter((r) => r.decidedAt! > seen).length;
}
export async function markAnswersSeen(userId: string, upTo: number) {
  if (upTo > (await answersSeenAt(userId))) await db.meta.put({ key: SEEN_PREFIX + userId, value: upTo });
}

/** Pieces already returned or asked for per product on this bill, restocked or not. Rejected requests don't count. */
export async function returnedQuantities(billId: string): Promise<Map<string, number>> {
  const done = new Map<string, number>();
  for (const r of await db.returns.where("billId").equals(billId).toArray())
    if (r.status !== "rejected") for (const l of r.lines) done.set(l.productId, (done.get(l.productId) ?? 0) + l.quantity);
  return done;
}

/**
 * Records a return. The return document, a stock-in movement per line (when restocking), the balances and ONE
 * outbox entry commit together or not at all. Remaining quantity is re-read inside the transaction, never trusted from the screen.
 */
export async function recordReturn({ bill, lines, reason, restock, userId, needsApproval }: ReturnInput): Promise<SalesReturn> {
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
    if (restock && !needsApproval)
      for (const [i, l] of returned.entries())
        await applyMovement({ productId: l.productId, warehouseId: bill.warehouseId, type: "return", quantityDelta: l.quantity, reference: returnNo, userId, transactionId: `${id}:${i}` }, false);

    const now = Date.now();
    const ret: SalesReturn = {
      id, returnNo, billId: bill.id, billNo: bill.billNo, warehouseId: bill.warehouseId, lines: returned,
      total: round2(returned.reduce((n, l) => n + l.quantity * l.unitPrice, 0)), reason, restock, status: needsApproval ? "requested" : "approved", createdBy: userId, clientCreatedAt: now, sync: "pending",
    };
    await db.returns.add(ret);
    await db.outbox.add({ transactionId: ret.id, kind: "return", payload: ret, state: "pending", attempts: 0, nextAttemptAt: now, createdAt: now });
    return ret;
  });
}
