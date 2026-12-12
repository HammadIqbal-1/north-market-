# Sales returns (design, approved 2026-12-11)

## Why
A customer brings a product back. Staff scan the receipt, choose what comes back, and the stock returns to the warehouse it was sold from. Today there is no return flow, and sales reports would be wrong after one.

## Goals
- `/returns` screen (sidebar, under Sales): scan or type a bill number, pick lines and quantities, give a reason, confirm.
- Partial returns. Returned quantity per bill line is tracked, so a line can never be returned more than was sold.
- Two outcomes per return: put back in stock (default) or "Faulty, don't restock" (refund recorded, stock unchanged).
- Return slip with its own barcode, printable like a receipt.
- Reports: sales shown net of refunds. Movements: new "Customer return" type.
- Offline-first, through the normal write path (one transaction: return document, movements, balances, one outbox item).

## Non-goals
- Payments or refund handling beyond recording the amount (original unit price).
- Purchase returns to suppliers. Exchanges. Return time limits.

## Constraints
- Screens use `src/db/repositories/*` only. Movements are immutable. Never store a client-supplied balance as truth.
- A bill that is not on this device cannot be returned; say so (it syncs in later).
- Stock goes back to the bill's own warehouse. Same role rules as Sales.

## Approaches considered
1. New `returns` table + `return` movement type + `return` outbox kind (chosen). Clear audit trail, easy to sync, easy to net out in reports.
2. Edit the original bill's lines. Rejected: bills are immutable snapshots.
3. Model a return as a negative sale. Rejected: loses the link to the original bill and the faulty/restock distinction.

## Parts decided by the builder
Return numbers `R-<WH>-0001` via `nextSeq`. Reasons: Changed mind, Faulty, Wrong item, Other. Dexie v6 adds `returns: "id, returnNo, billId, warehouseId, sync"`.
