import { db } from "@/db/local-db";
import type { Transfer, TransferCommand } from "@/types/inventory";
import { applyMovement, InsufficientStockError } from "./movements";
import { nextSeq } from "./numbering";

/** Raised when a step doesn't fit the transfer's status, e.g. dispatching twice or receiving before dispatch. */
export class TransferStateError extends Error {}

const tables = [db.transfers, db.movements, db.stock, db.outbox, db.meta, db.products];

async function queue(action: TransferCommand["action"], transfer: Transfer) {
  const now = Date.now();
  await db.outbox.add({
    transactionId: crypto.randomUUID(), // one idempotency key per step
    kind: "transfer",
    payload: { action, transfer: structuredClone(transfer), at: now },
    state: "pending", attempts: 0, nextAttemptAt: now, createdAt: now,
  });
}

const load = async (id: string) => {
  const t = await db.transfers.get(id);
  if (!t) throw new TransferStateError("This transfer isn't on this device.");
  return t;
};

async function dispatchIn(t: Transfer, userId: string) {
  if (t.status !== "draft") throw new TransferStateError(`Already ${t.status} — it can't be dispatched.`);
  for (const [i, l] of t.lines.entries()) {
    try {
      await applyMovement({ productId: l.productId, warehouseId: t.sourceId, type: "transfer_dispatch", quantityDelta: -l.quantity, reference: t.number, userId, transactionId: `${t.id}:d:${i}` }, false);
    } catch (e) {
      throw e instanceof InsufficientStockError ? new InsufficientStockError(e.available, l.name) : e;
    }
  }
  const next: Transfer = { ...t, status: "dispatched", dispatchedBy: userId, dispatchedAt: Date.now(), sync: "pending" };
  await db.transfers.put(next);
  await queue("dispatch", next);
  return next;
}

export interface CreateTransferInput {
  source: { id: string; code: string };
  destinationId: string;
  lines: { productId: string; quantity: number }[];
  userId: string;
  /** Create and dispatch in one go. */
  dispatch?: boolean;
}

export const createTransfer = ({ source, destinationId, lines, userId, dispatch }: CreateTransferInput): Promise<Transfer> =>
  db.transaction("rw", tables, async () => {
    if (source.id === destinationId) throw new RangeError("Pick two different warehouses.");
    if (lines.length === 0) throw new RangeError("Add at least one product.");
    if (new Set(lines.map((l) => l.productId)).size !== lines.length) throw new RangeError("Each product can appear once.");
    if (lines.some((l) => !Number.isInteger(l.quantity) || l.quantity < 1)) throw new RangeError("Quantities must be whole numbers of at least 1.");

    const products = await db.products.bulkGet(lines.map((l) => l.productId));
    const now = Date.now();
    // ponytail: numbers are per device+source warehouse; the server may renumber. The UUID is the real key.
    const number = `T-${source.code}-${String(await nextSeq(`seq:transfer:${source.id}`)).padStart(4, "0")}`;
    const draft: Transfer = {
      id: crypto.randomUUID(), number, sourceId: source.id, destinationId, status: "draft", createdBy: userId, createdAt: now, sync: "pending",
      lines: lines.map((l, i) => {
        const p = products[i];
        if (!p) throw new Error("A product on this transfer is no longer in the catalogue.");
        return { productId: p.id, name: p.name, sku: p.sku, quantity: l.quantity };
      }),
    };
    await db.transfers.add(draft);
    await queue("create", draft);
    return dispatch ? dispatchIn(draft, userId) : draft;
  });

export const dispatchTransfer = (id: string, userId: string) =>
  db.transaction("rw", tables, async () => dispatchIn(await load(id), userId));

export const receiveTransfer = (id: string, userId: string) =>
  db.transaction("rw", tables, async () => {
    const t = await load(id);
    if (t.status !== "dispatched") throw new TransferStateError(t.status === "received" ? "Already received." : `It hasn't been dispatched yet (${t.status}).`);
    for (const [i, l] of t.lines.entries())
      await applyMovement({ productId: l.productId, warehouseId: t.destinationId, type: "transfer_receipt", quantityDelta: l.quantity, reference: t.number, userId, transactionId: `${t.id}:r:${i}` }, false);
    const next: Transfer = { ...t, status: "received", receivedBy: userId, receivedAt: Date.now(), sync: "pending" };
    await db.transfers.put(next);
    await queue("receive", next);
    return next;
  });

export const cancelTransfer = (id: string) =>
  db.transaction("rw", tables, async () => {
    const t = await load(id);
    if (t.status !== "draft") throw new TransferStateError("Only a draft can be cancelled. A dispatched transfer must be received.");
    const next: Transfer = { ...t, status: "cancelled", cancelledAt: Date.now(), sync: "pending" };
    await db.transfers.put(next);
    await queue("cancel", next);
    return next;
  });
