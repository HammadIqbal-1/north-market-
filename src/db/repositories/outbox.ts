import { db } from "@/db/local-db";
import type { OutboxItem } from "@/types/inventory";

/** Queue a change for sync. Call inside the same transaction as the change itself (db.outbox must be in it). */
export function enqueue<K extends OutboxItem["kind"]>(kind: K, payload: Extract<OutboxItem, { kind: K }>["payload"]) {
  const now = Date.now();
  return db.outbox.add({ transactionId: crypto.randomUUID(), kind, payload, state: "pending", attempts: 0, nextAttemptAt: now, createdAt: now } as OutboxItem);
}

export interface FailedChange { id: string; kind: OutboxItem["kind"]; what: string; reason: string; at: number; discardable: boolean }

const KIND: Record<OutboxItem["kind"], string> = { movement: "Stock change", bill: "Bill", return: "Return", transfer: "Transfer", product: "Product", warehouse: "Warehouse", user: "User" };
function describe(i: OutboxItem): string {
  switch (i.kind) {
    case "bill": return `${i.payload.kind === "sale" ? "Sale" : "Purchase"} ${i.payload.billNo}`;
    case "return": return `Return ${i.payload.returnNo}`;
    case "transfer": return `Transfer ${i.payload.transfer.number} (${i.payload.action})`;
    case "product": return `Product ${i.payload.name}`;
    case "warehouse": return `Warehouse ${i.payload.name}`;
    default: return KIND[i.kind];
  }
}

/** Changes the server refused. They stay here until someone retries or the cause is fixed; nothing is deleted. */
export async function listFailed(): Promise<FailedChange[]> {
  const items = await db.outbox.where("state").equals("failed").sortBy("createdAt");
  return items.map((i) => ({ id: i.transactionId, kind: i.kind, what: describe(i), reason: i.lastError ?? "The server refused this change.", at: i.createdAt,
    // Only changes that never moved stock can be thrown away.
    discardable: i.kind === "warehouse" || i.kind === "product" || (i.kind === "return" && i.payload.status === "requested") }));
}
