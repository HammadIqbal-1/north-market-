# Inventory Management System --- Frontend Specification

## 1. Frontend objective

Build one responsive Next.js Progressive Web App for warehouse desktop
computers and owner mobile phones. The same application should provide
role-based screens and support offline warehouse workflows.

## 2. Stack

-   Next.js App Router
-   TypeScript
-   Tailwind CSS
-   shadcn/ui
-   Dexie.js (IndexedDB)
-   Serwist or another maintained Next.js-compatible PWA/service-worker
    solution
-   TanStack Query where useful for server state
-   Zod for client-side form validation

## 3. Application structure

Suggested routes: - `/login` - `/dashboard` - `/products` -
`/products/new` - `/products/[id]` - `/warehouses` - `/inventory` -
`/inventory/movements` - `/inventory/adjustments` - `/transfers` -
`/purchases` - `/sales` - `/reports` - `/users` (owner only) -
`/settings` (owner only)

Use route groups/layouts for authenticated pages and role-specific
navigation. Server-side/API authorization remains mandatory.

## 4. Main screens

### Dashboard

-   Stock summary cards: total SKUs, total units, low-stock count.
-   Warehouse comparison and stock overview.
-   Recent movements.
-   Pending sync count and last successful sync.
-   Clear offline/online/unstable connection indicator.

### Products

-   Search by name, SKU, and barcode.
-   Product list with category, prices, and status.
-   Create/edit product form.
-   Product detail with stock split by warehouse and movement history.
-   Avoid duplicating product records for each warehouse.

### Inventory

-   Warehouse selector.
-   Product search and current quantity.
-   Stock-in, stock-out, and adjustment forms.
-   Confirmation for consequential operations.
-   Show whether a change is saved locally or synchronized.

### Transfers

-   Source and destination warehouse.
-   Product lines and quantities.
-   Dispatch and receipt actions.
-   Statuses: Draft, Dispatched, Partially Received (if supported),
    Received, Cancelled.
-   Make pending/offline status obvious.

### Purchases and sales

-   Simple transaction forms with product line items, quantity, unit
    price, total, warehouse, and reference.
-   Keep the first version focused; do not introduce complex accounting
    workflows unless required.

### Reports

-   Stock by warehouse.
-   Combined stock.
-   Low-stock list.
-   Movement history filters.
-   Purchase/sales summaries.
-   Export controls when backend/reporting support is ready.

### User management

-   Owner-only account management.
-   Assign role and warehouse access.
-   Disable accounts without deleting historical audit references.

## 5. Offline-first behavior

-   Cache the application shell and essential static assets with the
    service worker.
-   Store the product catalogue and relevant warehouse data in
    Dexie/IndexedDB.
-   Store local transactions in a durable outbox before showing success.
-   Use a repository/data-access layer so screens do not care whether
    data comes from local IndexedDB or the API.
-   Show local changes immediately in the UI.
-   Display a pending-sync indicator on affected records and
    transactions.
-   Trigger sync on app startup, after operations, on online events, and
    through a manual retry control.
-   On app restart, reload pending operations from IndexedDB and resume
    synchronization.
-   Do not depend on Background Sync being available or running at an
    exact time.

## 6. Connection and sync UI

Use a small persistent status indicator and non-blocking toast/banner
messages: - **Offline:** "You're offline. Changes are saved on this
device and will sync when you're connected." - **Unstable:** "Connection
is unstable. Your changes are saved locally; syncing may be delayed." -
**Syncing:** "Syncing 12 pending changes..." - **Synced:** "All changes
synced." - **Needs attention:** "Some changes couldn't sync. Review the
affected transactions."

Important: Browser online status is only a hint. The app should verify
API reachability before declaring synchronization healthy.

## 7. UX rules

-   Keep warehouse workflows fast and low-click.
-   Make the active warehouse visible on every stock operation.
-   Require confirmation for stock adjustments, dispatch, receipt, and
    destructive actions.
-   Never display an offline transaction as cloud-confirmed.
-   Distinguish local save from server synchronization.
-   Provide clear empty, loading, offline, and error states.
-   Make tables usable on desktop and convert them to readable layouts
    on mobile.
-   Support keyboard navigation and accessible labels.

## 8. Suggested frontend folders

``` text
src/
  app/
    (auth)/
      login/
    (app)/
      dashboard/
      products/
      warehouses/
      inventory/
      transfers/
      purchases/
      sales/
      reports/
      users/
      settings/
    api/
  components/
    layout/
    navigation/
    dashboard/
    products/
    inventory/
    transfers/
    sync/
    ui/
  features/
    auth/
    products/
    inventory/
    transfers/
    sync/
  lib/
    api/
    validation/
    permissions/
  db/
    local-db.ts
    repositories/
  hooks/
  types/
```

## 9. Frontend implementation order

1.  App shell, responsive layout, login screens.
2.  Role-aware navigation and route protection.
3.  Product catalogue screens.
4.  Warehouse and inventory screens.
5.  Stock movement forms and history.
6.  Dexie schema and local repository layer.
7.  Outbox queue and sync status UI.
8.  Transfers, purchases, and sales screens.
9.  Reports and exports.
10. PWA installation, service-worker caching, offline/restart testing.

## 10. Frontend acceptance checks

-   App shell opens after installation without internet.
-   Warehouse user can search cached products offline.
-   A stock operation is saved to IndexedDB before the UI confirms local
    success.
-   Pending changes remain after browser restart.
-   Connection status is visible but does not block local work.
-   Users can identify which changes are pending, synced, or failed.
-   Owners can use the same app on mobile.
