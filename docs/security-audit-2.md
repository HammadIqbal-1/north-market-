# Cloudflare security audit, round 2 (APIs)

Run on 2026-12-17 with Cloudflare's `security-audit-skill`, static read only, on a clean snapshot of the code (no `.env` files, no git history). Full raw reports: `/home/m-s/audit/out-v2/SECURITY_AUDIT.md` and `FIX_PROMPT.md` (outside the repo).

Scope: `src/app/api/**`, `src/server/**`, `src/proxy.ts`, `next.config.ts`, the service worker, and the client code that trusts the API.

## Verdict

No auth bypass, no NoSQL injection, no secret leak and no access-control bug in what exists today.

Limit of that verdict: the only APIs are `health` and `auth/login`, `logout`, `register`, `verify`, `me`. There are no product, stock, user, warehouse or sync APIs yet, so role, warehouse and "someone else's data" checks could not be tested. That is where the real risk will be when they are built.

## The two testing flags

`DISABLE_RATE_LIMITS` and `OPEN_SIGNUP_FOR_TESTING` are ignored when `NODE_ENV=production`. The audit checked every place they are read and confirmed it, and the tests prove it.

They do still work on any non-production server that is reachable from the internet (staging, a self-hosted `next dev`). Never leave them on there. Remove both flags, and the `openSignup()` code in `src/server/auth.ts`, when testing ends. Steps are in `docs/security-tests.md`, section 5.

## Findings, most important first

| # | Finding | Severity | Fix |
|---|---|---|---|
| F3 | The sign-up code is not tied to a browser (login's is). An attacker who registers the owner's email with their own password gets about 15 blind guesses per 15 minutes at the code in the owner's inbox. | Low chance, total takeover | Bind the sign-up code to a cookie like login does |
| F2 | A stranger can use up the owner's email-keyed limits, or re-register 3 times per 15 minutes to overwrite the owner's pending code. First-owner setup and logins can be blocked, and the owner's inbox gets spammed. | Medium | Refuse to overwrite a live pending sign-up. Count only failed attempts on the email-keyed limits. |
| F8 | `/register` gives two different 403 messages, which reveals whether an email is the owner's and whether setup is finished. Gmail's connection (port 587) can also be downgraded to unencrypted by a network attacker. | Low | One identical message. Set `requireTLS` and timeouts in `mail.ts`. |
| F7 | No limit on request body size or email length. | Low | `.max(254)` on emails, `.max(100)` on names, cap the body at about 8 KB |
| H2 | `route()` checks the role but not the warehouse, and `api-locked.test.ts` is a text match: a file with one wrapped method and a bare `export const GET = async ...` would pass. The client outbox must be treated as untrusted once sync exists. | No attack today, easy to get wrong later | Brand the `route()` wrappers and test it by behavior. Add a `requireWarehouse` helper. Add `mongoose.set("sanitizeFilter", true)`. The server must never take `userId`, `role`, `warehouseIds` or `active` from a request body. |
| F1 | The per-IP limits trust `x-vercel-forwarded-for` and `x-real-ip`. These are safe only on Vercel. Anywhere else an attacker can forge them and get unlimited password hashing (a CPU and memory attack). | Depends on where you host | Add a `TRUSTED_PROXY=vercel\|xff\|none` setting and validate the value as an IP |
| F5 | Logout is best-effort (a failed request still leaves a valid 30-day server session). Local data (prices, stock, users) is not wiped when a different person signs in on the same device. | Medium on shared devices | Server-confirmed logout, and wipe local data on sign-out or account change, once the outbox can be checked |
| F6 | The trusted-device cookie is set automatically, lasts 1 year and cannot be listed or revoked. There is no password-reset route. No idle session timeout. | Low | Make "remember this device" a checkbox, shorten to 30 to 90 days, add device list and revoke, build reset |
| H1 | CSP is Report-Only, so nothing is enforced yet. | Hardening | Browse the signed-in screens with DevTools open, then switch to enforcing |
| H3 | `proxy.ts` skips prefetch requests, so a signed-out client can add that header and get the (empty) app shell. Rate-limit windows are fixed, not sliding. HSTS has no `preload`. Password policy is only length. | Hardening | See `FIX_PROMPT.md` item 10 |
| deps | `semver` ReDoS advisory (GHSA-rfgr-cjwv-66j6) via `@serwist/turbopack`. Build-time tooling only. | Low | pnpm override to `semver@>=7.8.6` |

## Checked and clean

- **Sessions:** 256-bit random token, only its SHA-256 is stored, httpOnly, SameSite=Lax, Secure in production, server-side expiry, `active` re-checked on every request.
- **Passwords:** scrypt, per-user salt, constant-time compare, dummy hash for unknown emails (no timing leak).
- **Codes:** 6 digits, HMAC-stored, 10-minute expiry, 5-try cap counted before comparing, single use. The login code is tied to a cookie.
- **CSRF:** writes need `Sec-Fetch-Site: same-origin` (or a matching `Origin`) and a JSON body. No CORS.
- **NoSQL injection:** every query input is a validated string or a server-made value.
- **Caching:** `/api/*` is `no-store`, and the service worker's network-only rule for `/api/` comes first.
- **Secrets:** `.env*` is ignored, only `.env.example` with placeholders is tracked, nothing found by grep.
- **Headers:** nosniff, frame deny, referrer policy, permissions policy, HSTS, no `X-Powered-By`.
- **XSS sinks:** the only `dangerouslySetInnerHTML` is a constant (the theme script, which carries the CSP nonce).

## What the audit could not check

- Where you deploy, and which IP headers that host sets (decides F1).
- Runtime behavior: CSP nonce propagation, rendered headers, service-worker cache contents.
- Role, warehouse, "someone else's data" and sync checks, because those APIs do not exist.
- Atlas index and TTL behavior, rate-limiter races, SMTP provider behavior.
- The Excel import and the UI beyond the auth files (grepped for XSS sinks only).
- It did not run the tests.

## My notes on the audit

- F3 is partly what my earlier sign-up takeover fix covers. That fix stops an attacker from *creating* the account after the owner's code is used. The blind-guess route is separate and still open.
- F5's "wipe local data on sign-out" is deliberately held back. Before sync exists, wiping would delete unsynced stock changes.
- This is the single-pass static read, not Cloudflare's full multi-agent run (about $17 to $51 per its README). Run the full one before launch.

## Suggested order

1. **Now (cheap, safe):** F3, F2, F8, F7, `requireWarehouse` and the branded `route()` test, `sanitizeFilter`, the `semver` override, and the `TRUSTED_PROXY` setting.
2. **When sync is built:** F5 (wipe local data), the outbox rules in H2.
3. **When Settings gets a Security screen:** F6 (device list, revoke, password reset).
4. **Before launch:** switch CSP to enforcing after a signed-in browser pass, remove both testing flags, rotate the Atlas password, remove the `northstock_test` privilege, run the full Cloudflare audit.
