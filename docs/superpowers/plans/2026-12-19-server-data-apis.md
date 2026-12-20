# Server Data APIs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Mongo the source of truth for products, warehouses, users and stock through locked Route Handlers, sync the offline Dexie cache with them, and remove the local dummy data.

**Architecture:** Business rules live in `src/server/services/*.ts` (take `me`, throw `AuthError`), thin `route()` handlers call them. The PWA keeps writing Dexie + outbox; a sync engine pushes outbox commands to `POST /api/sync/push` and merges `GET /api/sync/pull`. A Mongo transaction applies each command once, guarded by a `Receipt`.

**Tech Stack:** Next.js 16 Route Handlers, Mongoose 8 (Atlas replica set, transactions), Zod, Dexie, Vitest + fake-indexeddb.

**Spec:** `docs/superpowers/specs/2026-12-19-server-data-apis-design.md`. Also read `docs/backend.md`, `docs/roles.md`, skills `north-secure-api` and `north-offline-write-path`, and `node_modules/next/dist/docs/` (route handlers, dynamic `params` is a Promise in this Next version: check before writing `[id]` routes).

## Global Constraints
- Every handler uses `route()` from `src/server/api.ts`; none uses `publicRoute()`. Writes need `Content-Type: application/json` and same-origin (already in `guardRequest`).
- Tests that touch Mongo use database `northstock_test` only, load `.env.local` with `process.loadEnvFile`, and `test.skip` when `MONGODB_URI` is unset (pattern: `src/server/auth.test.ts`).
- Never print or log secrets, passwords, codes or cookies. Server modules start with `import "server-only"` only if they import `next/headers` or secrets (vitest cannot import `server-only`; keep services free of it and mock like `auth.test.ts` does if needed).
- Brand tokens only in UI; screens go through `src/db/repositories/*`, never `fetch`/Dexie directly.
- Verify with `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- **Do not commit and never push** (user rule in `docs/handoff.md`). If asked to commit later: one-line Conventional Commit, no `Co-Authored-By`.
- No client-supplied balance, role, `userId`, `warehouseIds` or total is ever trusted. Salesmen never receive `purchasePrice`.

## Review Focus
- Same `transactionId` pushed twice, or twice in parallel: one movement, same answer both times (Task 4, 5).
- Stock-out of more than is on hand, including two parallel pushes racing for the last unit: exactly one wins, balance never below 0 (Task 4).
- Body such as `{"sku":{"$ne":null}}`, 10 MB strings, negative or fractional quantities, 5000-item batches: 400, no Mongo error text (Task 1, 5).
- Salesman reading another warehouse's stock/bills, or pushing a purchase, product, transfer or user: 403 (Task 2, 3, 4, 5).
- Pull page boundary: no row skipped when a collection hits the page limit (Task 5).
- Last active owner demoted or disabled, and a disabled user's still-open session (Task 3).
- Unsent local outbox when a different account signs in; dummy rows must never be pushed (Task 7).

---

### Task 1: Models, counters, audit log, wire schemas

**Files:**
- Modify: `src/server/models.ts` (add `seq` to Product, Warehouse, User, Stock, Movement; add models below)
- Create: `src/server/ledger-base.ts`, `src/lib/validation/sync.ts`
- Test: `src/lib/validation/sync.test.ts`

**Interfaces:**
- Produces (models.ts): `AuditLogModel` (`actorId, action, entityType, entityId, meta, at`), `BillModel` (`_id`=bill id, `kind, billNo, warehouseId, lines[{productId,name,sku,quantity,unitPrice}], total, createdBy, clientCreatedAt, seq`), `ReturnModel` (same shape + `billId, billNo, reason, restock, returnNo`), `TransferModel` (`number, sourceId, destinationId, lines, status, createdBy, dispatchedBy?, receivedBy?, ... , seq`), `CounterModel` (`_id: "seq"`, `n`).
- Produces (ledger-base.ts): `nextSeq(session: ClientSession): Promise<number>` ($inc on `CounterModel`), `audit(session: ClientSession | null, actorId: string, action: string, entityType: string, entityId: string, meta?: Record<string, unknown>): Promise<void>`.
- Produces (sync.ts): `commandSchema` (Zod discriminated union on `kind`: `movement | bill | return | transfer | product | warehouse | user`), `pushBodySchema = { deviceId: string(max 64), items: commandSchema[] (max 50) }`, types `Command`, `PushResult = { transactionId: string; status: "accepted" | "rejected"; reason?: string }`. All strings capped (names 120, reasons 300, ids 64), quantities `int().min(1).max(1_000_000)` except movement delta (`int`, non-zero, abs <= 1_000_000), money `number().min(0).max(1e9)`; `.strict()` so unknown keys (e.g. `role`, `userId`, `balance`) are rejected.

- [ ] **Step 1: Write failing tests** in `sync.test.ts`: `rejects object-valued ids ({"$ne":null})`, `rejects unknown keys such as balance and userId`, `rejects a 51-item batch`, `rejects fractional and zero quantity`, `accepts a minimal valid sale bill`.
- [ ] **Step 2:** `pnpm vitest run src/lib/validation/sync.test.ts` fails (module missing).
- [ ] **Step 3:** Implement `sync.ts`, models and `ledger-base.ts` per the interfaces. Add unique/lookup indexes: `Bill {warehouseId, seq}`, every `seq` field indexed.
- [ ] **Step 4:** Tests pass; `pnpm typecheck` clean.

### Task 2: Products and warehouses routes

**Files:**
- Create: `src/server/services/catalogue.ts`, `src/app/api/products/route.ts`, `src/app/api/products/[id]/route.ts`, `src/app/api/warehouses/route.ts`, `src/app/api/warehouses/[id]/route.ts`, `src/server/test-session.ts` (test helper that `vi.mock`s `./session` so a test can act as `owner`, `warehouse`, or nobody)
- Test: `src/server/services/catalogue.test.ts`

**Interfaces:**
- Consumes: Task 1 models, `nextSeq`, `audit`; `requireUser` semantics from `src/server/session.ts`.
- Produces: `listProducts(me: Me): Promise<WireProduct[]>` (no `purchasePrice` key at all when `me.role === "warehouse"`), `saveProduct(me, input: ProductInput, id?: string)` (owner only; SKU/barcode unique, duplicate gives `AuthError(409, "That SKU is already used.")`), `listWarehouses(me)` (owner all; warehouse user only `me.warehouseIds`), `saveWarehouse(me, input, id?)` (owner only). Routes: `GET`/`POST /api/products`, `PATCH /api/products/[id]`, same for warehouses. Reuse `src/lib/validation/product.ts` and `warehouse.ts` schemas, made `.strict()`; client supplies `id` (UUID) on create so Dexie ids equal server ids.

- [ ] **Step 1: Failing tests**: `salesman product list has no purchasePrice key`, `salesman POST /api/products is 403`, `no cookie is 401`, `duplicate sku is 409`, `salesman sees only assigned warehouses`, `malformed body is 400`, `audit row written on product price change`.
- [ ] **Step 2:** Run them, expect FAIL.
- [ ] **Step 3:** Implement services, then routes as `export const GET/POST/PATCH = route(handler, { roles })`. Every write: Zod `.parse`, `limit(\`write:${me.id}\`, 120, 60)`, `nextSeq`, `audit`.
- [ ] **Step 4:** Tests pass; `api-locked.test.ts` still passes.

### Task 3: Users routes (owner only)

**Files:**
- Create: `src/server/services/users.ts`, `src/app/api/users/route.ts`, `src/app/api/users/[id]/route.ts`
- Test: `src/server/services/users.test.ts`

**Interfaces:**
- Consumes: `SessionModel`, `UserModel`, existing reset-email starter in `src/server/auth.ts` (read its real name/signature before use).
- Produces: `listUsers(me): Promise<WireUser[]>` (never `passwordHash`, `trustedDevices`), `inviteUser(me, input: { name, email, role, warehouseIds })` (creates an account with a random unusable password hash and emails the sign-in code via the existing reset flow; the person then picks a password; owner role may only be created by an owner; warehouse users need >= 1 existing warehouse), `updateUser(me, id, patch: { name?, role?, warehouseIds?, active? })`.
- Rules: role change, warehouse change or `active:false` runs `SessionModel.deleteMany({ userId })`; cannot demote/disable the last active owner or yourself; every change audited.

- [ ] **Step 1: Failing tests**: `invite creates user without leaking hash`, `salesman is 403 on every users route`, `disabling a user deletes their sessions`, `last active owner cannot be demoted`, `cannot disable yourself`, `unknown warehouse id is 400`.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Pass.

### Task 4: Ledger service (idempotent, transactional)

**Files:**
- Create: `src/server/services/ledger.ts`
- Test: `src/server/services/ledger.test.ts`

**Interfaces:**
- Consumes: Task 1 (`Command`, `nextSeq`, `audit`, models).
- Produces: `applyCommand(me: Me, deviceId: string, cmd: Command): Promise<PushResult>`. It opens `mongoose.startSession().withTransaction`, first looks up `ReceiptModel` by `cmd.transactionId` (or entity id) and returns the stored result if present, otherwise authorizes, applies, writes the Receipt and returns `accepted`. Business rejections (insufficient stock, product inactive, unknown warehouse, not allowed) are stored as `rejected` Receipts with a safe `reason` and are NOT thrown; infrastructure errors are thrown so the client retries.
- Rules: warehouse access via the same check as `requireUser({ warehouseId })` (extract a pure `canUseWarehouse(me, id)` into `src/server/session.ts` and reuse). Owners may do every kind. Salesmen: only `bill` kind `sale` and `return`, only on assigned warehouses. Server recomputes `total` and, for salesmen, sets each `unitPrice` from the product's current `sellingPrice` (my call; owners keep their snapshot). Stock changes use one conditional update per line: `StockModel.updateOne({productId, warehouseId, quantity: {$gte: -delta}}, {$inc: {quantity: delta}, $set: {seq}}, {upsert only for delta > 0})`; zero matches means reject with "Only N in stock". Movements from bills/returns/transfers get ids `${entityId}:${lineIndex}` so replays cannot duplicate. Transfer `dispatch` removes stock at source; `receive` requires access to the destination warehouse and adds stock there; each is its own Receipt id (`${transferId}:dispatch`). Standalone `movement` kind: owner only, `adjustment` needs a reason, `userId` always `me.id`.

- [ ] **Step 1: Failing tests**: `same transactionId twice creates one movement and returns the same result`, `two parallel sales for the last unit: one accepted one rejected, stock is 0`, `stock-out beyond balance is rejected with a reason and no movement`, `salesman purchase is rejected`, `salesman sale in unassigned warehouse is rejected`, `sale total ignores client total and client unitPrice`, `transfer dispatch then receive moves stock once, replay changes nothing`, `receive without destination access is rejected`, `ledger sum equals Stock quantity after a mixed batch`.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Pass (run 3 times; parallel test must not flake).

### Task 5: Sync push/pull routes

**Files:**
- Create: `src/server/services/sync.ts`, `src/app/api/sync/push/route.ts`, `src/app/api/sync/pull/route.ts`, `src/app/api/inventory/movements/route.ts` (owner only, paged by `before` cursor, max 100)
- Test: `src/server/services/sync.test.ts`

**Interfaces:**
- Produces: `pushBatch(me, body: z.infer<typeof pushBodySchema>): Promise<{ results: PushResult[] }>` (sequential `applyCommand`, order preserved, one bad item never blocks the rest); `pull(me, cursor: number): Promise<{ cursor: number; hasMore: boolean; products; warehouses; stock; movements; bills; returns; transfers; users }>`. `GET /api/sync/pull?cursor=N` parses `cursor` with Zod (`coerce.number().int().min(0)`), per-collection page limit 300. If any collection fills its page, the new `cursor` is the smallest "last seq" among full collections and other collections are trimmed to `seq <= cursor`, `hasMore: true`. Salesmen get only their warehouses' stock/movements/bills/returns, products without `purchasePrice`, no `users` (only themselves); owners get everything (users without secrets).
- Rate limit: `limit(\`sync:${me.id}\`, 120, 60)` on both routes.

- [ ] **Step 1: Failing tests**: `pull returns nothing a salesman may not see (cost, other warehouse, users)`, `pull pagination across a full page skips no row`, `push of 51 items is 400`, `push with a $ne id is 400`, `rejected item does not stop the batch`, `no cookie is 401 on both routes`, `salesman GET /api/inventory/movements is 403`.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Pass.

### Task 6: Client sync engine

**Files:**
- Create: `src/features/sync/engine.ts`, `src/features/sync/use-sync.ts`, `src/lib/api/sync.ts` (the only place that calls `fetch` for sync, like `src/lib/api/auth.ts`)
- Modify: `src/app/providers.tsx` (mount `useSync`), `src/components/sync/status-pill.tsx` (show pending/failed counts + manual retry), `src/types/inventory.ts` only if a field is missing
- Test: `src/features/sync/engine.test.ts` (fake-indexeddb, `vi.stubGlobal("fetch")`)

**Interfaces:**
- Produces: `pushOutbox(): Promise<void>`, `pullChanges(): Promise<void>`, `syncNow(): Promise<void>` (push then pull, single-flight so two triggers never overlap), `toCommand(item: OutboxItem): Command` (strips `Product.image`).
- Rules: pending items whose `nextAttemptAt <= now` are sent in batches of 50 and marked `syncing`; `accepted` → `synced` (and the matching bill/movement/return/transfer row `sync: "synced"`); `rejected` → `failed` with `lastError` (never deleted, never auto-retried); network/5xx/429 → `attempts+1`, `nextAttemptAt = now + min(2^attempts*2s, 5min)`; 401 → stop and let `fetchMe` sign the user out. Pull merges with `bulkPut` (re-pulling from `cursor - 50`), never overwrites rows that are locally `pending/syncing/failed`, keeps local `Product.image`, and replaces a `StockBalance` only when no pending movement exists for that product+warehouse. Triggers: startup, after outbox write (Dexie `creating` hook on `outbox`), `online`, manual retry, every 60 s while visible.

- [ ] **Step 1: Failing tests**: `accepted marks outbox and bill synced`, `rejected stays failed and is not retried`, `network error backs off and keeps the item`, `401 stops syncing`, `pull does not overwrite a pending local bill`, `pull keeps the local product image`, `two syncNow calls send one request`, `product image never appears in a push body`.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Pass; `pnpm typecheck && pnpm lint`.

### Task 7: Clear the dummy data on first bind

**Files:**
- Modify: `src/db/repositories/users.ts` (`adoptAccount`)
- Test: extend `src/db/repositories/users.test.ts`

**Interfaces:**
- Produces: `adoptAccount(me)` keeps its signature. New rule using `db.meta` key `boundUser`: absent → clear every table (including outbox and old demo ids), set `boundUser = me.id`; equal → just upsert the user; different → if `db.outbox` has unsent items throw `UserError("This device still has unsent changes from another account. Sign back in with that account to send them.")`, else clear all and rebind. `meta.cursor` is reset to 0 whenever tables are cleared.

- [ ] **Step 1: Failing tests**: `first sign-in clears legacy dummy rows and outbox`, `same user signing in again keeps local data`, `different user with unsent outbox is blocked and nothing is deleted`, `different user with empty outbox gets a clean device`.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Pass; manually confirm in the browser later (Task 9 QA).

### Task 8: Hook screens to the server-owned flows

**Files:**
- Modify: `src/db/repositories/products.ts`, `warehouses.ts`, `users.ts` only where a rule must now follow the server (server errors surface as the outbox `failed` reason); screens that created local-only ids keep working because ids are UUIDs shared with the server.
- Create: `src/lib/api/admin.ts` for online-only owner actions that cannot be queued (invite a user: server emails the code, so it must be online, show "You're offline" like auth does).
- Modify: `src/app/(app)/users/page.tsx` (invite action calls `admin.inviteUser`; edits go through `PATCH`), add a "Sync issues" list to `src/app/(app)/settings/page.tsx` showing `failed` outbox items with the reason and a Retry button.
- Test: component-free repository tests for the changed repositories.

- [ ] **Step 1:** Failing tests for the changed repository behaviour (`invite requires the server; offline shows the offline message and creates nothing locally`).
- [ ] **Step 2-4:** Implement, run tests, `pnpm typecheck && pnpm lint`.

### Task 9: Probes, docs, audits and QA (process task)

- [ ] **Step 1: Full local check** `pnpm typecheck && pnpm lint && pnpm test && pnpm build`; fix everything.
- [ ] **Step 2: Outside probe** each new route with `curl`: no cookie (401), forged cookie (401), salesman on owner routes (403), salesman on an unassigned warehouse (403), malformed body (400); record in `docs/security-tests.md`. Needs the user's dev server and a throwaway salesman; ask before creating accounts.
- [ ] **Step 3: Quick audit** with skills `north-secure-api` (checklist) and `security-review` on the new `src/server/services/**`, `src/app/api/**`; fix findings.
- [ ] **Step 4: Cloudflare `security-audit` run 1.** In `/home/m-s/audit/workspace`: copy the repo to `/home/m-s/audit/north-market-copy-v4` (strip `.env*`, `.git`, `.claude`, `.impeccable`, `.gstack`, `node_modules`), run `node .claude/skills/security-audit/advise.cjs --repo <copy>`, **show the user the agent count, cost and warnings and wait for approval**, run, then fix confirmed findings in the real repo and add tests. Runs 2 and 3: repeat on a fresh copy (`-v5`, `-v6`) with a new output directory each; each needs approval. Stop and report if a run reports a launch-blocker that needs a decision.
- [ ] **Step 5: Full QA** in the user's Chrome (extension) or `browse` if the user allows: sign up/in as owner, create warehouse and product, stock in, sale as salesman, transfer dispatch+receive, go offline and sell, come back online and confirm sync, check the dummy data is gone, check a salesman sees no cost price anywhere (including network responses). Report every failure honestly.
- [ ] **Step 6:** Update `docs/handoff.md` (what exists, what is open) and remind the user of the deferred auth fixes (`project-auth-hardening-reminder`).
