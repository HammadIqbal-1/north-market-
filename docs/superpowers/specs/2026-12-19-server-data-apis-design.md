# Server data APIs: design (approved 2026-12-19)

## Intent
Today all business data (products, warehouses, stock, bills, transfers, users) lives only in this browser's IndexedDB (Dexie `north-inventory`), seeded with dummy rows. Move the source of truth to Mongo behind locked Route Handlers, keep Dexie as the offline cache plus outbox, and delete the dummy data. Owners use phones, salesmen use warehouse desktops, so offline writes must still work and sync later.

## Goals
- Every route built with `route()` (never public), Zod-validated, role and warehouse checked on the server.
- Salesmen never receive `purchasePrice`/cost (stripped server-side).
- Stock only changes through immutable movements applied in a Mongo transaction. Never trust a client balance. No negative stock.
- Idempotent: the client `transactionId`/`id` is the key; a retry returns the stored result (`Receipt`).
- Audit log for user, adjustment, transfer and rejection events (who, when, never secrets).
- First real sign-in clears the dummy local data.

## Non-goals
Reports API (reports keep computing from pulled local data), product image upload (images stay on-device), CSP enforcement, round-3 auth findings, trusted-device list. Each is a later item in `docs/handoff.md`.

## Approaches
1. **Command sync (chosen)**: client outbox items are commands (`movement`, `bill`, `return`, `transfer`, `product`, `warehouse`, `user`). `POST /api/sync/push` applies each once and answers per item; `GET /api/sync/pull?cursor` returns permitted changes. Matches `docs/backend.md` and the existing outbox/repository design, so screens barely change.
2. One REST route per action (`/api/sales`, `/api/transfers/:id/dispatch`...). More surface to lock and audit, and the offline outbox would need a second dispatcher.
3. Server-only, no local cache. Breaks the offline requirement.

## Design
- **Read/admin routes** (REST, `route()` with roles): `GET/POST /api/products`, `PATCH /api/products/:id`; `GET/POST /api/warehouses`, `PATCH /api/warehouses/:id`; `GET/POST /api/users`, `PATCH /api/users/:id` (owner only; role change or deactivation deletes that user's sessions; last active owner cannot be demoted or disabled).
- **Stock/sync**: `POST /api/sync/push` (batch capped, each item validated, warehouse access checked via `requireUser({ warehouseId })`, applied in one transaction with its Receipt), `GET /api/sync/pull?cursor=` (products with cost stripped for salesmen, warehouses, own stock, movements, bills, transfers; salesmen only their warehouses), `GET /api/inventory/movements` (owner).
- **Server rules**: salesmen may push only `sale` bills and returns for their warehouses; owners everything. Stock-out that would go below zero is rejected with a reason and kept `failed` on the client. Transfer dispatch/receive are separate idempotent commands (receipt only by destination warehouse access).
- **Cursor**: a server `seq` stamped from an atomic counter inside each transaction. `ponytail:` commits can land out of order, so the client re-pulls from `cursor - 50` (upserts are idempotent); real fix only if throughput ever needs it.
- **Client**: `src/features/sync` engine (startup, after write, `online`, manual retry; exponential backoff; permanent rejections stay visible). Repositories still write Dexie + outbox in one transaction. First sign-in with no `meta.boundUser` clears all Dexie tables including the outbox (my call: dummy data is never pushed). A different user later signing in on a device with an unsent outbox is blocked with a message, not wiped.
- **Rate limits**: per-user limit on push/pull and writes via `limit()`.

## Order of work
1. Models/indexes (`AuditLog`, `Counter`, `seq`), shared Zod schemas. 2. Products, warehouses, users routes. 3. Ledger service + push/pull. 4. Client sync engine and dummy-data wipe. 5. Tests (Atlas `northstock_test`), locked-route test entries.
Then: quick audit, three Cloudflare `security-audit` runs with fixes between, full QA. Each audit run gets its agent count and cost shown first and waits for approval.

## Left to the builder
Exact field names on wire payloads, batch/page sizes, error texts.
