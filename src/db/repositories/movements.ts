import { db } from "@/db/local-db";
import type { MovementType, StockMovement } from "@/types/inventory";

export class InsufficientStockError extends Error {
  constructor(public available: number, public product?: string) {
    super(`${product ? `${product}: only` : "Only"} ${available} in stock in this warehouse.`);
  }
}

export interface MovementInput {
  productId: string;
  warehouseId: string;
  type: MovementType;
  /** Signed change. The client never sends a balance as truth — only deltas. */
  quantityDelta: number;
  reason?: string;
  /** e.g. a bill number; shown in history. */
  reference?: string;
  userId: string;
  /** Pass the id the server will derive (e.g. `${billId}:0`) when a bill, return or transfer owns this movement; omit for a standalone one. */
  transactionId?: string;
}

/**
 * Core of the offline write path. MUST run inside a Dexie transaction that includes
 * movements, stock and outbox. `queue: false` is for movements owned by a bill (the bill is the synced unit).
 */
export async function applyMovement(input: MovementInput, queue = true): Promise<StockMovement> {
  if (!Number.isInteger(input.quantityDelta) || input.quantityDelta === 0) throw new RangeError("Quantity must be a non-zero whole number.");
  const key: [string, string] = [input.productId, input.warehouseId];
  const available = (await db.stock.get(key))?.quantity ?? 0;
  // ponytail: negative stock always rejected; owner-approved exception policy is still an open client decision.
  if (available + input.quantityDelta < 0) throw new InsufficientStockError(available);

  const now = Date.now();
  const movement: StockMovement = {
    transactionId: input.transactionId ?? crypto.randomUUID(),
    productId: input.productId,
    warehouseId: input.warehouseId,
    type: input.type,
    quantityDelta: input.quantityDelta,
    reason: input.reason || undefined,
    reference: input.reference,
    userId: input.userId,
    clientCreatedAt: now,
    sync: "pending",
  };
  await db.movements.add(movement);
  await db.stock.put({ productId: input.productId, warehouseId: input.warehouseId, quantity: available + input.quantityDelta });
  if (queue) await db.outbox.add({ transactionId: movement.transactionId, kind: "movement", payload: movement, state: "pending", attempts: 0, nextAttemptAt: now, createdAt: now });
  return movement;
}

/**
 * The offline write path (see .claude/skills/north-offline-write-path):
 * movement + balance projection + outbox entry commit together or not at all.
 * Callers may show "saved on this device" only after this resolves.
 */
export const recordMovement = (input: MovementInput): Promise<StockMovement> =>
  db.transaction("rw", db.movements, db.stock, db.outbox, () => applyMovement(input));
