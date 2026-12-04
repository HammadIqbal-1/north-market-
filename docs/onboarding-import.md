# First-time setup and product import (planned)

Click-through mockup: `docs/onboarding-flow.html`, tabs 2 and 3. Not built yet; roles come first.

## Setup checklist (Admin only, first sign-in)

1. Account created (done by signing in).
2. Add warehouses.
3. Bring in products (import below, or one by one).
4. Add the team: create the Salesman account and pick their warehouse.
5. Optional: shop details printed on bills (Settings > Bills).

Each step ticks itself from the data (warehouse count, product count, user count), so it works in any order and offline. Hide the checklist when 1 to 4 are done.

## Product import

File: `.xlsx` or `.csv`, read in the browser on the Admin's device. Flow: template or own file, upload, match columns, preview, import, result.

- Columns: Name*, SKU*, Barcode, Category, Cost, Price, Low-stock level, one quantity column per warehouse.
- Column matching is automatic; unsure matches are flagged and can be changed.
- Preview saves nothing. Each row is Ready, Imported with a note (for example no category, price below cost) or Cannot import (missing name, duplicate SKU in the file, negative price).
- Import every good row, and give the failed rows back as a downloadable file with row number and reason.
- Existing SKU: Skip by default, or Update details. Opening stock is never added twice.
- Quantity columns become opening-balance movements per warehouse through the normal write path (see skill `north-offline-write-path`), never a typed-in balance.
- Undo removes only what that import created, until someone sells or moves one of those products.
- Photos are not in the file; add them per product afterwards.

## Decisions to make before building

- Spreadsheet library for `.xlsx` (reading only). CSV needs none.
- Whether Undo is worth building for v1.
