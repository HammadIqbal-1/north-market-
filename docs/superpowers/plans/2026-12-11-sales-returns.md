# Sales Returns Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can scan a sales receipt, return some or all of its items, and have stock go back to the bill's warehouse (or be recorded as faulty), with reports net of refunds.

**Architecture:** A new `returns` Dexie table and `SalesReturn` document, written with the normal offline write path in one transaction (return doc, `return` movements, balances, one outbox item). A new `/returns` screen reads and writes only through `src/db/repositories/returns.ts`.

**Tech Stack:** Next.js App Router (client pages), Dexie, vitest with fake-indexeddb, existing `ScanInput`, `Receipt` barcode and `nextSeq` helpers.

**Spec:** `docs/superpowers/specs/2026-12-11-sales-returns-design.md`

## Global Constraints

- Screens use `src/db/repositories/*`, never Dexie or `fetch` directly.
- Movements are immutable; never store a client-supplied balance as truth.
- Brand tokens only (`bg-coral`, `card`, `PageHero`); no raw hex in components.
- Stock returns to the bill's own warehouse. A bill not on this device cannot be returned.
- Run `pnpm typecheck && pnpm lint && pnpm test` before each commit.

## Review Focus

- Scanned code with spaces or lower case ("  s-wh1-0001 ") must still find the bill.
- A purchase bill number ("P-...") must be refused as not returnable.
- Returning the same line twice must stop at the quantity sold (second attempt over the remainder is rejected, atomically).
- Quantity 0, negative or fractional must be rejected with no partial write.
- A faulty (non-restock) return changes no stock but still records the refund and consumes the returnable quantity.
- The sync consumer must not choke on the new `return` outbox kind.

---

### Task 1: Data layer

**Files:**
- Modify: `src/types/inventory.ts` (add `"return"` to `MovementType`; add `ReturnReason`, `ReturnLine`, `SalesReturn`; add `{ kind: "return"; payload: SalesReturn }` to `OutboxItem`)
- Modify: `src/db/local-db.ts` (add `returns!: Table<SalesReturn, string>`; `version(6).stores({ returns: "id, returnNo, billId, warehouseId, sync" })`)
- Modify: `src/features/inventory/labels.ts` (`return: "Customer return"`)
- Modify: the outbox consumer under `src/` that switches on `kind` (grep `"transfer"` in `src/features/sync` or `src/db/repositories/outbox.ts`) so `return` is handled like `bill`
- Create: `src/db/repositories/returns.ts`
- Test: `src/db/repositories/returns.test.ts`

**Interfaces:**
- Produces:
  - `type ReturnReason = "changed_mind" | "faulty" | "wrong_item" | "other"`
  - `interface SalesReturn { id; returnNo; billId; billNo; warehouseId; lines: { productId; name; sku; quantity; unitPrice }[]; total: number; reason: ReturnReason; restock: boolean; createdBy; clientCreatedAt; sync: SyncState }`
  - `findSaleByNumber(code: string): Promise<Bill | undefined>` (trim, case-insensitive, sales only)
  - `returnedQuantities(billId: string): Promise<Map<string, number>>`
  - `recordReturn(i: { bill: Bill; lines: { productId: string; quantity: number }[]; reason: ReturnReason; restock: boolean; userId: string }): Promise<SalesReturn>`
  - `class ReturnTooManyError extends Error` (message names the product and how many can still be returned)

- [ ] **Step 1: Write failing tests** in `returns.test.ts` (reuse `recordBill` to create a sale of 5 × product A in warehouse W; start stock at 10):
  - `finds a sale by messy scan` → `findSaleByNumber(" s-w-0001 ")` returns the bill; `findSaleByNumber("P-W-0001")` returns `undefined`.
  - `restock return adds stock back with a ledger entry` → return 2: stock goes 5 → 7; one movement `{type:"return", quantityDelta:2, reference: returnNo}`; one outbox item `kind:"return"`; `total` = 2 × unit price.
  - `cannot return more than was sold, across returns` → return 3 ok, then 3 more rejects with `ReturnTooManyError`, stock unchanged by the failed call, `returnedQuantities` = 3.
  - `faulty return leaves stock alone but uses up the quantity` → `restock:false`: stock unchanged, no movement, `returnedQuantities` = 2.
  - `rejects zero, negative and fractional quantities with no write`.
- [ ] **Step 2:** Run `pnpm vitest run src/db/repositories/returns.test.ts`; expect FAIL (module missing).
- [ ] **Step 3:** Implement the types, Dexie v6, label, outbox handling and `returns.ts`. One `db.transaction("rw", [db.returns, db.movements, db.stock, db.outbox, db.meta], …)`; number via `nextSeq("seq:return:" + warehouseId)` as `R-<code>-0001` (take the warehouse code from the bill number's middle segment or `db.warehouses.get`); movements via `applyMovement(..., false)` with the single outbox item for the return (mirror `recordBill`).
- [ ] **Step 4:** Run the file's tests, then `pnpm typecheck && pnpm lint && pnpm test`; expect all PASS.
- [ ] **Step 5:** Commit `feat: sales return data layer`.

### Task 2: Reports net of refunds

**Files:**
- Modify: `src/features/reports/reports.ts` (`salesAndPurchases(bills, opts)` gains optional `opts.returns: SalesReturn[]`; refunds reduce `sales.total`, `sales.units` and the daily `sales`/`salesUnits` and per-product revenue; add `sales.refunded` total)
- Modify: `src/app/(app)/reports/page.tsx` (load returns, pass them in; show "Refunded" next to Sales when > 0)
- Test: `src/features/reports/reports.test.ts`

**Interfaces:** Consumes `SalesReturn` from Task 1. Produces nothing new.

- [ ] **Step 1:** Add test `sales are shown net of refunds`: one 100.00 sale, one 40.00 return on the same day → `sales.total` 60, `sales.refunded` 40, daily sales for that day 60; and a return in another warehouse is ignored when `warehouseId` is set.
- [ ] **Step 2:** Run it; expect FAIL.
- [ ] **Step 3:** Implement per the file list above (apply the same warehouse and date window filters the bills get).
- [ ] **Step 4:** `pnpm test`; expect PASS.
- [ ] **Step 5:** Commit `feat: reports net of returns`.

### Task 3: Returns screen

**Files:**
- Create: `src/app/(app)/returns/page.tsx`, `src/components/billing/return-slip.tsx` (80 mm slip, same pattern and `#receipt` print rule as `receipt.tsx`, titled "Return slip", with a barcode of `returnNo`)
- Modify: `src/lib/permissions/nav.ts` (add `{ href: "/returns", label: "Returns", icon: Undo2 }` after Sales, with the same role access as Sales)
- Modify: `src/components/navigation/bottom-nav.tsx` only if it lists items explicitly (otherwise it follows `navFor`)

**Interfaces:** Consumes `findSaleByNumber`, `returnedQuantities`, `recordReturn`, `ReturnTooManyError` (Task 1).

- [ ] **Step 1:** Build the page with `PageHero`: `ScanInput` (no camera needed unless `useCameraSupported`, reuse as in `bill-screen.tsx`) → on scan `findSaleByNumber`; show "Bill not found on this device" or "That's a purchase bill" style messages. Found bill: a card with bill number, date, then one row per line showing sold / already returned / remaining, with `QtyStepper` (max = remaining; lines with 0 remaining are disabled and labelled "Fully returned").
- [ ] **Step 2:** Below the lines: reason `<select>` (Changed mind, Faulty, Wrong item, Other), a "Faulty, don't restock" switch (`ui/switch.tsx`), the refund total, and a coral "Return items" button (disabled until at least one piece is chosen). Use `ConfirmDialog` before saving. Show errors from `ReturnTooManyError` inline.
- [ ] **Step 3:** After success show "Saved on this device" and the `ReturnSlip` with Print and "New return" buttons (copy the layout from the receipt view in `bill-screen.tsx`); below the scan box list the last 5 returns (`db.returns` via `useLiveQuery`).
- [ ] **Step 4:** Verify: `pnpm typecheck && pnpm lint && pnpm test`; then in the browser scan an existing sale number, return 1 piece, and check Inventory units +1, Movements shows "Customer return", Reports sales net, and returning past the sold quantity is blocked.
- [ ] **Step 5:** Commit `feat: returns screen`.
