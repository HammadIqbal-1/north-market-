# Refund Approval and Own-Bills-Only Implementation Plan

> Execute with superpowers:executing-plans (inline). Steps use checkboxes.

**Goal:** A salesman's return is a request an admin approves; a salesman's device holds only their own bills; admins get an email.
**Architecture:** `status` on the return document. The server decides it from the role; approval is an owner-only online route that writes the movements. Pull is scoped by `createdBy`; devices clean themselves once through the `access` stamp.
**Tech Stack:** Next.js Route Handlers, Mongoose, Dexie, Vitest, nodemailer (already installed).
**Spec:** docs/superpowers/specs/2026-12-26-refund-approval-own-bills-design.md

## Global Constraints
- Every API uses `route()`. The client never sends `status`. Never store a client balance.
- Missing `status` means `approved`. No new dependencies. No raw hex in components.
- DB tests one file at a time on `northstock_test`. No commits or pushes until the user asks.

## Review Focus
- Two admins decide at once: stock moves once (Task 1).
- A request still in the outbox must not hide server stock (Task 2).
- A refused request can be discarded and frees the quantity (Task 2).
- Cleanup never deletes unsent sales or returns (Task 3).
- Names in the email are escaped; a resend sends no second mail (Task 4).

### Task 1: Server status, approval, own-bill pull
Files: `src/types/inventory.ts`, `src/server/models.ts`, `src/server/services/ledger.ts`, `sync.ts`, `src/app/api/returns/[id]/route.ts`; test `src/server/services/refunds.test.ts`.
Produces: `ReturnStatus`, `isApproved(r)`, `decideReturn(me, id, "approve"|"reject")`, `applyCommand(me, dev, cmd, onRequested?)`, `pushBatch -> { results, requested: RefundRequest[] }`.
- [ ] Failing tests: request leaves stock; approve twice moves once; salesman 403; rejected frees quantity; salesman refused on colleague's bill; pull hides colleague bill and includes admin return on own bill
- [ ] Implement; run `pnpm vitest run src/server/services/refunds.test.ts`, then ledger and sync tests

### Task 2: Device write path and totals
Files: `src/db/repositories/returns.ts`, `src/features/sync/engine.ts`, `src/features/reports/reports.ts`, `src/lib/api/admin.ts`.
Produces: `recordReturn({ ..., needsApproval })`, `decideReturn(id, decision)`, `waitingReturns()`.
- [ ] Failing tests: request writes no movement and no stock change; dirtyStock ignores it; rejected not counted; stats and sales count approved only; discard of refused request
- [ ] Implement; run returns, engine and reports tests

### Task 3: Clean old devices
Files: `src/db/repositories/users.ts`; test `users.test.ts`.
- [ ] Failing test: salesman refresh removes colleague's synced bill and return, keeps own, admin's return on own bill, and unsent rows
- [ ] Implement with `access` stamp prefixed `v2:`; run users tests

### Task 4: Admin email
Files: `src/server/mail.ts`, `src/server/services/refund-mail.ts`, `src/app/api/sync/push/route.ts`.
Produces: `notifyAdmins(by: Me, requests: RefundRequest[], appUrl?: string)`.
- [ ] Failing tests: one mail per active admin, none on resend, name escaped
- [ ] Implement with `after()`; run refunds and mail tests

### Task 5: Screens, docs, full check
Files: returns page, bill screen, bill history, reports page, user page, settings sync issues, navigation badge, `docs/roles.md`.
- [ ] Salesman "Ask for refund" and live status; admin waiting list; approved-only badges and lists; poll every 30 s on Returns
- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
