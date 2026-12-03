---
name: north-offline-write-path
description: Use when adding or changing any stock-changing operation (stock in/out, adjustment, transfer, purchase, sale) or sync/outbox UI in the North inventory PWA.
---

# Offline write path

Every stock-changing action, in this order:

1. Generate `transactionId` (`crypto.randomUUID()`) on the client — it is the idempotency key.
2. In ONE `db.transaction("rw", db.movements, db.stock, db.outbox, ...)`: insert the `StockMovement` (sync: `pending`), update the `StockBalance` projection, insert the `OutboxItem`.
3. Only after that transaction commits, show "Saved on this device". Never show "synced" until the server accepts the transaction.
4. Trigger sync (startup, after write, `online` event, manual retry). Verify API reachability — `navigator.onLine` is only a hint.
5. Outcomes: accepted → `synced`; transient error → backoff retry; rejected → `failed`, keep visible with the reason. Never delete failed items.

Rules: movements are immutable (correct with compensating movements); no last-write-wins on quantities; stock-out must not go negative unless an owner-approved exception exists; show the active warehouse on every stock form; confirm adjustments, dispatch and receipt.
