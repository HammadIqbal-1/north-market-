---
name: north-secure-api
description: Use whenever you create or change a Route Handler (anything under src/app/api), a server module in src/server, auth, sessions, OTP, or anything that reads or writes MongoDB in the North inventory PWA. Every API must be locked.
---

# Every API is locked

An API is reachable by anyone who knows the URL. It is safe only because the server refuses strangers. Hiding UI never counts.

## The rule

Build every Route Handler with the wrappers in `src/server/api.ts`, never a bare `export function GET`:

```ts
// Locked (the default): signed-in user required, optional role list.
export const GET = route(async (req, me) => { ... }, { roles: ["owner"] });

// Open on purpose. Only sign-in and sign-up. Needs an entry in PUBLIC in src/server/api-locked.test.ts.
export const POST = publicRoute(async (req) => { ... });
```

`route` already does: cross-site and non-JSON rejection on writes, Mongo connection, session check (401), role check (403), and turns thrown errors into safe JSON. `src/server/api-locked.test.ts` fails the build if a route skips the wrappers or is public without being listed.

## Every handler, in this order

1. **Validate input with Zod** (`.parse`). Strings only for ids and emails, so `{ "$ne": null }` style objects are rejected before Mongo sees them. Cap string lengths.
2. **Authorize the resource, not just the user.** Warehouse routes call `requireUser({ warehouseId })` (owners pass, warehouse users only their assigned ones). Ownership of a record is checked on the server, never read from the body.
3. **Never trust client numbers or roles.** No client-supplied balance, price total, role, `userId` or `warehouseIds` on writes. Take `me.id` from the session. See skill `north-offline-write-path`.
4. **Strip what the role may not see.** Salesmen never receive `purchasePrice`, cost, margin or stock value, removed on the server (`docs/roles.md`).
5. **Rate limit** anything unauthenticated or expensive with `limit(key, max, seconds)` from `src/server/auth.ts`, before doing the expensive work.
6. **Errors are generic.** Throw `AuthError(status, safeMessage)`. Never return stack traces, Mongo errors, or whether an account exists.
7. **Idempotent writes** use the client `transactionId` as `_id`; a retry returns the stored result.
8. **Audit** sensitive actions (user changes, adjustments, transfers, rejections) with who and when. Never log passwords, codes, tokens or cookies.

## Client side and caching

- `localStorage` session and role are a display cache only. The server decides (`/api/auth/me`); never gate data on them.
- The service worker must never cache `/api/*` (`src/app/sw.ts` forces NetworkOnly). Do not add API caching rules; screens read from Dexie.
- CSV and spreadsheet exports go through `toCsv`, which neutralises `= + - @` formulas. Do not write cells by hand.
- Keep `.gstack/`, `.env*` and browser profiles out of git and out of any copy you hand to another tool.

- When password change, role change or deactivation routes exist, they must delete all of that user's sessions (`SessionModel.deleteMany({ userId })`).
- Per-IP limits use `limitIp()` (unknown IP gets a stricter bucket). Login/verify also limit per email+IP and per email.

## Secrets and data

- Secrets only in `.env.local` (gitignored). Server modules start with `import "server-only"` when they touch `next/headers` or secrets. Never read `MONGODB_URI`, `AUTH_SECRET` or `SMTP_*` in client code, never print them.
- Store only hashes of session tokens, OTP codes and device tokens (`hmac` in `src/server/otp.ts`). Passwords use `src/server/password.ts`.
- Mongo user stays least-privilege (`readWrite` on `northstock` only).

## Before you say it is done

Run `pnpm typecheck && pnpm lint && pnpm test`, then probe the route from outside with no cookie, a forged cookie, a wrong role, a wrong warehouse, and a malformed body. Each must be 401, 401, 403, 403 and 400. Say which you tried.
