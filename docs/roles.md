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
| Sales (scan, bill, print) | Yes | Yes. Recent bills shows the active warehouse only, and a salesman sees only their own |
| Products | Full | Look up name, price, stock. Read-only. No purchase cost field |
| Inventory | Full: In / Out / Adjust, movements | Stock levels only. No actions, no Movements tab |
| Dashboard, Reports | Yes | Hidden |
| Purchases | Yes | Hidden |
| Returns | Returns at once; approves or rejects salesmen's requests | Asks for a refund on their own sales only; nothing moves until an Admin approves. Admins are emailed; the salesman gets the answer and any note on the bell |
| Transfers | Create, dispatch, receive, cancel | Receive only: sees transfers on the way to, or arrived at, their own warehouses. No drafts, no outgoing, no staff names |
| Warehouses, Users | Yes | Hidden |
| Settings | Yes | Yes: appearance, scanning, their warehouses, sync issues with retry and discard. No backup download |
| Cost price, margin, stock value, retail value | Visible | Never shown, on any screen |

Open question from the design review: who receives deliveries and moves stock between warehouses? For now only Admins. If daily work needs it, add a third role (Stock keeper) rather than loosening Salesman.

## How it is built

- `src/lib/permissions/nav.ts` is the one table of which role opens which screen (`roles` per item, plus `EXTRA` for sub-screens such as Movements). It drives the sidebar, the phone tab bar, the More page, and the route guard.
- `AppShell` calls `allowed(role, path)`. A screen the role may not use sends them to `homeFor(role)` (Sales for a salesman) instead of showing a half-empty page.
- `src/lib/permissions/permissions.ts` holds the finer rules as `Permission`s: `cost`, `stock`, `bills`. Use `useCan("cost")` in a component. Adding a role later means adding one row to `PERMISSIONS` and the nav table.
- `useActiveWarehouse` limits a salesman to the warehouses on their account, so the switcher, Sales and Inventory only ever show those.
- `src/features/auth/session.ts` remembers who signed in on this device (`north.session` in localStorage). It is a display cache only: `/api/auth/me` and every API route decide on the server.

## Rules that must also live on the server

Hiding things in the UI is a convenience, not security. When the backend arrives, every Route Handler must check the caller's role and, for salesmen, their warehouse assignment:

- Salesmen never receive `purchasePrice` in API responses (strip it server-side, not in the client).
- A salesman's device holds only their own sales, plus returns against them.
- A salesman's return is stored as `requested`; only `POST /api/returns/[id]` (Admin) approves or rejects it.
- Salesmen may only create `sale` bills and read stock for their own warehouses. They cannot create movements, purchases, transfers, products, warehouses or users.
- An Admin account cannot be disabled or demoted if it is the last active one (already enforced locally in `users.ts`).

## Known limits today

- Sign-in is by email, password and an emailed code on a new device. People are added by an owner on the Users screen (online only). The invite saves an `Invite` (no account yet) and emails a 6-digit code that works for 7 days with 5 tries. The person opens Sign in → “I'm a salesman” (`/join`), enters their email, the code and a password of their own, and only then is the account created, with their job title, warehouses and who invited them. Nobody is ever sent a password. Admins see pending invites on the Users screen and can resend or cancel them.
- The server now decides what each device receives: a salesman's sync never includes `purchasePrice` (stored as 0 locally), purchase bills, movements, transfers or other warehouses. Data already in a browser from older builds is cleared the first time the device signs in to a server account.
