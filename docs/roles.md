# Roles and permissions

Two roles, same app. What a person sees depends on their account. Visual preview: `docs/onboarding-flow.html`, tab 1.

| UI name | Stored id | Who | Warehouses |
| --- | --- | --- | --- |
| Admin | `owner` | The two owners | All |
| Salesman | `warehouse` | Counter / warehouse staff | Only the ones assigned on the Users screen |

The stored ids are unchanged so existing data and sync payloads keep working. Show people `ROLE_LABEL` from `src/lib/permissions/permissions.ts`, never the id.

## Modules

| Module | Admin | Salesman |
| --- | --- | --- |
| Sales (scan, bill, print) | Yes | Yes. Recent bills list shows only their own |
| Products | Full | Look up name, price, stock. Read-only. No purchase cost field |
| Inventory | Full: In / Out / Adjust, movements | Stock levels only. No actions, no Movements tab |
| Dashboard, Reports | Yes | Hidden |
| Purchases, Transfers | Yes | Hidden |
| Warehouses, Users, Settings | Yes | Hidden |
| Cost price, margin, stock value, retail value | Visible | Never shown, on any screen |

Open question from the design review: who receives deliveries and moves stock between warehouses? For now only Admins. If daily work needs it, add a third role (Stock keeper) rather than loosening Salesman.

## How it is built

- `src/lib/permissions/nav.ts` is the one table of which role opens which screen (`roles` per item, plus `EXTRA` for sub-screens such as Movements). It drives the sidebar, the phone tab bar, the More page, and the route guard.
- `AppShell` calls `allowed(role, path)`. A screen the role may not use sends them to `homeFor(role)` (Sales for a salesman) instead of showing a half-empty page.
- `src/lib/permissions/permissions.ts` holds the finer rules as `Permission`s: `cost`, `stock`, `bills`. Use `useCan("cost")` in a component. Adding a role later means adding one row to `PERMISSIONS` and the nav table.
- `useActiveWarehouse` limits a salesman to the warehouses on their account, so the switcher, Sales and Inventory only ever show those.
- `src/features/auth/session.ts` remembers who signed in on this device (`north.session` in localStorage). The Login screen looks the username up in the local users table. There is no password until the server exists.

## Rules that must also live on the server

Hiding things in the UI is a convenience, not security. When the backend arrives, every Route Handler must check the caller's role and, for salesmen, their warehouse assignment:

- Salesmen never receive `purchasePrice` in API responses (strip it server-side, not in the client).
- Salesmen may only create `sale` bills and read stock for their own warehouses. They cannot create movements, purchases, transfers, products, warehouses or users.
- An Admin account cannot be disabled or demoted if it is the last active one (already enforced locally in `users.ts`).

## Known limits today

- Sign-in is username only and signing out leaves the device on the fallback Admin if someone opens a screen directly. Real sessions come with the auth phase.
- The local database on a shared computer still holds cost prices in IndexedDB; hiding them in the UI does not protect against someone opening the browser tools. Accept this for the offline phase, or strip cost from salesmen's synced data once the server decides what each device receives.
