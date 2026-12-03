# Inventory Management System --- Backend Specification

## 1. Backend objective

Provide secure APIs, central inventory records, authentication,
reporting, and reliable synchronization for the offline-first Next.js
PWA.

## 2. Stack

-   Next.js Route Handlers (initial backend)
-   TypeScript
-   MongoDB Atlas
-   Mongoose
-   Zod for request validation
-   Secure session-based authentication
-   Server-side role and warehouse authorization

A separate Express service is not needed for the initial release. Keep
business logic in reusable server-side modules so it can be extracted
later if scale or deployment needs justify it.

## 3. Backend responsibilities

-   Authenticate users and manage sessions.
-   Enforce owner and warehouse-user permissions.
-   Maintain products, categories, warehouses, and stock.
-   Process purchases, sales, adjustments, and transfers.
-   Maintain immutable stock movement history.
-   Accept offline sync batches safely.
-   Prevent duplicate transaction processing.
-   Return clear per-transaction sync outcomes.
-   Provide reports and audit history.

## 4. Suggested API routes

Authentication: - `POST /api/auth/login` - `POST /api/auth/logout` -
`GET /api/auth/me`

Products: - `GET /api/products` - `POST /api/products` -
`GET /api/products/:id` - `PATCH /api/products/:id`

Warehouses and stock: - `GET /api/warehouses` -
`GET /api/warehouses/:id/stock` - `GET /api/inventory/movements` -
`POST /api/inventory/adjustments`

Transactions: - `POST /api/purchases` - `POST /api/sales` -
`POST /api/transfers` - `POST /api/transfers/:id/dispatch` -
`POST /api/transfers/:id/receive`

Synchronization: - `POST /api/sync/push` -
`GET /api/sync/pull?cursor=...` - `GET /api/sync/status`

Reports and administration: - `GET /api/reports/stock` -
`GET /api/reports/movements` - `GET /api/reports/low-stock` -
`GET /api/users` (owner only) - `POST /api/users` (owner only) -
`PATCH /api/users/:id` (owner only)

Route names can change during implementation, but API behavior and
permissions must remain explicit.

## 5. Data model outline

### User

-   name
-   email/username
-   passwordHash
-   role: owner \| warehouse
-   assignedWarehouseIds
-   active
-   timestamps

### Product

-   name
-   sku (unique)
-   barcode (optional, unique when present)
-   categoryId
-   purchasePrice
-   sellingPrice
-   reorderLevel
-   active
-   timestamps

### Warehouse

-   name
-   code
-   address/description
-   active

### WarehouseStock

-   productId
-   warehouseId
-   quantity
-   updatedAt
-   unique compound index on productId + warehouseId

Treat this as a current-balance projection/cache. Stock movements remain
the audit ledger.

### StockMovement

-   transactionId (globally unique idempotency key)
-   productId
-   warehouseId
-   type
-   quantityDelta
-   referenceType/referenceId
-   reason
-   performedBy
-   clientCreatedAt
-   serverReceivedAt
-   sync metadata

Accepted movements should be immutable. Corrections should create
compensating movements.

### Purchase / Sale

-   transactionId
-   warehouseId
-   line items (productId, quantity, unitPrice)
-   totals
-   reference
-   createdBy
-   timestamps

### StockTransfer

-   sourceWarehouseId
-   destinationWarehouseId
-   line items
-   status
-   dispatchedBy / dispatchedAt
-   receivedBy / receivedAt
-   timestamps

### AuditLog

-   actorId
-   action
-   entityType
-   entityId
-   relevant before/after metadata
-   timestamp

### SyncReceipt / IdempotencyRecord

-   transactionId (unique)
-   deviceId
-   userId
-   result/status
-   processedAt
-   rejection reason where relevant

## 6. Inventory consistency rules

-   Never accept a client-supplied stock balance as the authoritative
    new balance.
-   Accept stock operations as transaction commands or movement events
    with unique IDs.
-   Validate product, warehouse, user permission, quantity, and business
    rules on the server.
-   Apply a movement and update the corresponding balance consistently.
-   Use MongoDB transactions where multi-document atomicity is required.
    MongoDB deployment must support transactions (replica set or sharded
    cluster); verify the selected Atlas configuration.
-   Use unique indexes to enforce SKU and transaction ID uniqueness.
-   If a transaction ID has already been processed, return its original
    result rather than applying it again.
-   Define a stock-negative policy. Reject operations that would make
    stock negative unless an explicit business rule permits them.
-   Do not silently merge conflicting offline stock edits.

## 7. Offline sync protocol

Each client-generated transaction should contain: - `transactionId`
(UUID) - `deviceId` - `userId` or authenticated session identity -
`type` - `warehouseId` - transaction payload / movement lines -
`clientCreatedAt` - optional client sequence number

Push flow: 1. Client sends a batch of pending operations. 2. Server
authenticates the user and verifies warehouse access. 3. Server
validates each operation. 4. Server checks the idempotency record. 5. If
already processed, return the stored result. 6. If new and valid, apply
it once and persist the result. 7. If invalid/conflicting, return a
rejection with a clear reason. 8. Client marks accepted operations
synced and retains rejected ones for review.

Pull flow: - Return cloud changes since a stable server
cursor/version. - Client merges catalogue and permitted remote records
into local storage. - Do not overwrite unsynchronized local
operations. - Use server-generated ordering/cursors rather than relying
only on client clocks.

Retries: - Retry transient network/server failures with exponential
backoff. - Do not endlessly retry permanent validation or permission
failures. - Keep rejected transactions visible until resolved. - Provide
manual retry after the underlying issue is corrected.

## 8. Conflict and transfer handling

-   Two independent offline warehouses cannot know each other's latest
    stock.
-   If both issue the same last units while disconnected, the cloud
    cannot guarantee the combined stock remains valid without
    reservation/central connectivity.
-   Choose a business policy: allow provisional offline stock-out and
    flag reconciliation, or restrict offline stock-out based on a safety
    buffer/allocated stock.
-   Transfers must have explicit dispatch and receipt. A dispatched
    transfer is in transit until the destination confirms receipt.
-   Avoid automatic quantity overwrite or "last write wins" for stock.
-   Record reconciliation as explicit adjustment movements with audit
    trail.

## 9. Security

-   Hash passwords using a modern password-hashing algorithm
    (e.g. Argon2id or bcrypt with appropriate cost).
-   Use secure, HttpOnly, SameSite cookies for sessions where
    applicable.
-   Enforce authorization in every protected API route/service.
-   Validate all input with Zod and reject unexpected/invalid values.
-   Apply rate limiting to authentication and sensitive endpoints.
-   Keep secrets in environment variables; never expose database
    credentials to the browser.
-   Use HTTPS in production.
-   Do not expose MongoDB directly to clients.
-   Log security-relevant events without logging passwords or secrets.

## 10. Backups and operations

-   Enable automated MongoDB Atlas backups appropriate to the plan.
-   Define retention and recovery objectives with the client.
-   Test restoring a backup before launch.
-   Monitor API errors and failed sync operations.
-   Provide a way to inspect unresolved sync records.
-   Document how to reinstall the PWA and recover a warehouse computer.

## 11. Backend implementation order

1.  Database connection, schemas, indexes, and seed data.
2.  Authentication, sessions, roles, and authorization.
3.  Products, categories, and warehouses.
4.  Stock movement service and balance projection.
5.  Purchases, sales, adjustments, and transfers.
6.  Idempotency and sync push endpoint.
7.  Pull/cursor endpoint and client reconciliation contract.
8.  Reports and exports.
9.  Audit logging, rate limiting, backups, and monitoring.
10. Integration tests for duplicate sync, offline conflicts, stock
    limits, and transfer lifecycle.

## 12. Backend acceptance checks

-   Unauthorized users cannot access protected records.
-   Warehouse users cannot operate on unassigned warehouses.
-   Duplicate transaction IDs never create duplicate stock movements.
-   Stock balances match the accepted movement ledger.
-   Invalid or conflicting sync operations return actionable errors.
-   Sync retries are safe.
-   Transfer dispatch and receipt are separately recorded.
-   Database backup restoration is tested.
