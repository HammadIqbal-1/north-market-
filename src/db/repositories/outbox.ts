import { db } from "@/db/local-db";
import type { OutboxItem } from "@/types/inventory";

/** Queue a change for sync. Call inside the same transaction as the change itself (db.outbox must be in it). */
export function enqueue<K extends OutboxItem["kind"]>(kind: K, payload: Extract<OutboxItem, { kind: K }>["payload"]) {
  const now = Date.now();
  return db.outbox.add({ transactionId: crypto.randomUUID(), kind, payload, state: "pending", attempts: 0, nextAttemptAt: now, createdAt: now } as OutboxItem);
}
