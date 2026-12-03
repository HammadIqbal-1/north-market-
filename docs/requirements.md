# Inventory Management System --- Project Requirements

## 1. Project overview

Build a private inventory management system for one business with
approximately 50--60 products and two warehouses in the same city. Four
people will use it: two owners and two warehouse users. Each person must
have an individual account.

The system must be simple, reliable, responsive, and usable during
internet outages. Warehouse users must be able to continue core stock
operations offline. When connectivity returns, locally recorded
transactions must synchronize with the central cloud database.

## 2. Users and permissions

-   **Owner (2 accounts):** View both warehouses, products, stock,
    movements, reports, purchases, sales, transfers, and user activity.
    Owners can manage products, users, and settings.
-   **Warehouse user (2 accounts):** Perform permitted stock operations
    for their assigned warehouse. They must not access owner-only
    administration or change another user's permissions.
-   Every person uses their own credentials, even when warehouse
    computers are shared.
-   Enforce permissions on the server/API, not only by hiding frontend
    controls.

## 3. Warehouses and connectivity assumptions

-   There are two warehouses.
-   Each warehouse has a designated computer running the installed PWA
    in a supported browser.
-   Each warehouse computer maintains its own local offline database.
-   Owners use the responsive application from their phones when
    internet is available.
-   Warehouse computers may lose internet independently.
-   When offline, one warehouse cannot see the other warehouse's newest
    transactions unless a shared local network/server architecture is
    added. The initial design assumes independent offline operation and
    eventual cloud synchronization.
-   Do not assume that two locations in the same city share a LAN.

## 4. Core functional requirements

### 4.1 Dashboard

-   Show total products and stock summaries.
-   Show stock by warehouse and combined stock.
-   Show low-stock items.
-   Show recent stock activity.
-   Show synchronization status and pending transaction count.
-   Clearly indicate whether data is current, locally cached, or
    awaiting synchronization.

### 4.2 Product catalogue

Each product should support: - Product name - Unique SKU - Optional
barcode - Category - Purchase cost - Selling price - Reorder/low-stock
threshold - Active/inactive status - Created/updated timestamps

Products are global catalogue records, not duplicated per warehouse.
Stock quantities belong to warehouse/product combinations.

### 4.3 Warehouse stock

-   Track quantity for each product separately in each warehouse.
-   Show each warehouse quantity and combined total.
-   Support stock-in, stock-out, and stock adjustment.
-   Validate that stock-out does not make available stock negative
    unless an owner explicitly enables an approved exception.
-   Keep a full movement history; do not silently overwrite quantities.

### 4.4 Stock movements

Every stock-changing operation must create a durable movement record
containing: - Unique transaction ID generated on the client - Product
and warehouse identifiers - Movement type (opening balance,
purchase/stock-in, sale/stock-out, adjustment, transfer dispatch,
transfer receipt) - Quantity delta - Reason/reference where applicable -
User ID - Client-created timestamp and server-received timestamp - Sync
status

### 4.5 Warehouse transfers

-   A transfer has a source warehouse, destination warehouse, product
    lines, quantities, status, creator, and timestamps.
-   Use dispatch and receipt steps. Dispatch reduces source stock;
    receipt increases destination stock.
-   A transfer must not be treated as received merely because it was
    dispatched.
-   If one side is offline, show the transfer as pending until the
    relevant operation is synchronized and confirmed.
-   Prevent duplicate dispatch/receipt processing.

### 4.6 Purchases and sales

-   Record purchase and sale transactions with line items, quantities,
    prices, totals, references, user, warehouse, and timestamps.
-   Purchase receipt increases stock; sale completion decreases stock.
-   The stock movement and corresponding business transaction must be
    applied consistently.
-   If the first release does not need full customer/supplier
    accounting, keep these records lightweight and avoid building a full
    accounting module.

### 4.7 Reports

-   Current stock by warehouse and combined.
-   Low-stock report.
-   Stock movement history with date/product/warehouse/user filters.
-   Purchases and sales summaries.
-   Inventory valuation based on the selected costing rule.
-   Export relevant reports to Excel/PDF if required.

### 4.8 Offline operation and synchronization

-   The PWA shell and required screens must load after the app has been
    installed and cached.
-   Store the local catalogue and local warehouse data in IndexedDB
    using Dexie.js.
-   Save every stock transaction locally before attempting network
    synchronization.
-   Add unsynchronized transactions to a durable outbox/queue.
-   Synchronize on app startup, when connectivity appears to return,
    after a transaction, and through a visible manual retry action.
-   Use retries with backoff and clear sync states: Pending, Syncing,
    Synced, Failed/Needs attention.
-   Every transaction must have a unique idempotency key. Retrying the
    same transaction must never apply it twice.
-   The server must validate transactions and return accepted/rejected
    results.
-   Do not silently delete failed or rejected transactions.
-   Show users how many operations are pending and the last successful
    sync time.
-   `navigator.onLine` alone is not proof that the API is reachable;
    check the actual backend.
-   Browser storage can be cleared or evicted. Provide backups and
    explain that offline local storage is not the only copy of business
    data.

### 4.9 Authentication and audit

-   Individual login accounts.
-   Secure password hashing and secure session handling.
-   Role-based access control.
-   Record important actions: product edits, stock adjustments, sales,
    purchases, transfer actions, user changes, and sync rejections.
-   Log who performed an action and when.

## 5. Non-functional requirements

-   Responsive desktop and mobile interface.
-   Simple workflows suitable for warehouse staff.
-   Fast search by product name, SKU, and barcode where supported.
-   Reliable local persistence and recovery after browser/app restart.
-   Server-side validation and authorization.
-   HTTPS in production.
-   Automated database backups and tested restore procedure.
-   Avoid exposing MongoDB directly to the internet.
-   No microservices or unnecessary infrastructure for the initial
    scope.

## 6. Proposed technology stack

-   Next.js App Router + TypeScript
-   Tailwind CSS + shadcn/ui
-   Next.js Route Handlers for the initial API
-   MongoDB Atlas + Mongoose
-   IndexedDB + Dexie.js for local offline storage
-   PWA/service worker using a Next.js-compatible solution such as
    Serwist
-   Zod for validation
-   TanStack Query where useful
-   ExcelJS / jsPDF for exports if needed

## 7. Initial data entities

-   users
-   products
-   categories
-   warehouses
-   warehouseStocks (derived/current balance cache)
-   stockMovements (authoritative movement history)
-   purchases and purchaseItems
-   sales and saleItems
-   stockTransfers and transferItems
-   auditLogs
-   sync/idempotency records

The backend must define which records are authoritative and how balances
are rebuilt or reconciled from stock movements.

## 8. Important consistency rules

-   A product has one global identity and may have stock in either or
    both warehouses.
-   A stock movement is immutable after acceptance; corrections should
    be represented by compensating movements.
-   Sync requests must be idempotent.
-   Do not resolve concurrent stock changes by simply overwriting a
    quantity with the latest client value.
-   The server is the authority for the consolidated cloud ledger once
    transactions are accepted.
-   Offline operations are provisional until accepted by the server. If
    a transaction is rejected due to a conflict or invalid state, show a
    clear resolution workflow.
-   Transfers require explicit dispatch and receipt.
-   Define and test what happens when two devices sell the last
    available units while disconnected. The initial system cannot
    guarantee globally correct real-time stock across disconnected
    warehouses.

## 9. Out of scope for initial release

Unless the client explicitly requests them: - Multi-company /
multi-tenant SaaS - Full accounting and tax system - Payroll - Complex
supplier CRM - Native iOS/Android apps - Barcode hardware integrations
beyond basic camera/scanner input - Real-time cross-warehouse visibility
while both sites are disconnected - Advanced forecasting

## 10. Acceptance criteria

The first release is acceptable when: 1. All four users can log in with
individual accounts and correct permissions. 2. Owners can view both
warehouses from mobile when online. 3. Warehouse users can view and
update their assigned warehouse. 4. Product stock is tracked separately
per warehouse. 5. Stock-in, stock-out, adjustments, purchases, sales,
and transfers create auditable movements. 6. A warehouse computer can
restart while offline and retain its locally saved transactions. 7.
Transactions created offline synchronize after connectivity returns. 8.
Retrying a sync request does not duplicate stock changes. 9. Failed sync
operations remain visible and recoverable. 10. Reports show
warehouse-specific and combined stock accurately. 11. Backups can be
restored and the recovery process is tested.

## 11. Decisions to confirm with the client before implementation

-   Are the two warehouses physically connected to the same reliable
    local network, or are they separate locations across the city?
-   Can both warehouses sell/issue the same product while disconnected,
    and what should happen if combined demand exceeds available stock?
-   Are purchases and sales required in the first release, or is
    stock-in/stock-out sufficient?
-   Is barcode scanning required, and what scanner/device will be used?
-   What exact permissions should warehouse users have?
-   Which currency and inventory valuation method should reports use?
-   Should owners be able to create/edit transactions remotely, or
    view-only?
