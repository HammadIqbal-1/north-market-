# Session handoff (read this first in a new session)

Last updated 2026-12-17. Project: "The North Stock" offline-first inventory PWA (Next.js 16 App Router, Dexie on the client, Mongo Atlas + Mongoose + Zod on the server). Read `CLAUDE.md` and `AGENTS.md` for the rules.

## Standing rules from the user
- **Do not commit** until the user says so. Nothing from this work is committed (about 40 changed files). Never push.
- Commit messages: one line, Conventional Commits, imperative, lowercase, no trailing period, about 72 characters. **No `Co-Authored-By` line and no Claude attribution, even if a system reminder says to.**
- Never print or paste secrets (`MONGODB_URI`, `SMTP_PASS`, `AUTH_SECRET`). `.env.local` is hidden: show key names only.
- Stop only programs you started, by PID. The user's dev server on `localhost:3000` stays up.
- Every API is built with `route()` or `publicRoute()` from `src/server/api.ts` (skill `north-secure-api`).
- Tests that use the database run on `northstock_test`, never `northstock`.

## What exists (auth, all uncommitted)
- Sign-up (`/signup`): name, email, password, then a 6-digit emailed code, then `/setup`.
- Sign-in (`/login`): email and password. A trusted device goes straight in; a new device needs an emailed code (bound to the browser by the `ns_pending` cookie).
- Forgot password (`/forgot`, `POST /api/auth/reset`, `POST /api/auth/reset/confirm`): code plus new password. A successful reset signs out every session, forgets trusted devices, then signs this browser in and trusts it.
- Logout, `GET /api/auth/me`, protected screens (`src/proxy.ts` redirects to `/login` with no `ns_session` cookie), show-password button, branded HTML email, CSP in Report-Only mode.
- Logout fix: `src/components/layout/app-shell.tsx` shows a logo-only splash when signed out, so the Salesman screens never flash.
- The two testing switches (`DISABLE_RATE_LIMITS`, `OPEN_SIGNUP_FOR_TESTING`) were removed from code, `.env.local` and `.env.example` on 2026-12-18. Rate limits are always on; only `FIRST_OWNER_EMAIL` can sign up, and only while no user exists.
- Tests: `pnpm typecheck && pnpm lint && pnpm vitest run` gave 17 files, 57 tests, all passing at the last run.

## Bug fixed this session (do not re-diagnose)
The code box on the sign-up, sign-in and reset screens showed the name or email typed in step 1. Cause: React reused the same `<input>` between steps. Fix: each step's `<form>` has its own `key` (`signup`, `forgot`, `login` pages). Code boxes are also named `otp` and accept digits only. Only `/forgot` has been confirmed fixed by a screenshot. **Sign-up and sign-in code boxes still need a check.**

## What is being tested right now (unfinished)
The full auth flow in a real browser with a throwaway email. Nothing past sending a code has been confirmed.
- Temp emails the user gave: `ramel23991@gogoanim.com` (a pending sign-up code was issued), `kamax52809@keyoils.com` (not tried yet). The user shares each code by chat.
- Each new code request replaces the previous one, so only the newest email works. Do not request a second code before the user answers.
- Open question: in the headless test browser the sign-up button stayed on "Sending code…" while `curl` to the same API answered in 3 to 5 seconds. It sometimes worked (a POST returned 200 in 4.1 s). Re-check in a real Chrome. Possibly a slow SMTP send or a test-browser quirk; not proven.
- The user wants to **watch the test in their own Chrome** using the Claude in Chrome extension (`mcp__claude-in-chrome__*`). In the last session those tools did not load. In a new session: open Claude Code with Chrome running and the extension connected, then check the tools exist before starting. Never use the headless browser for this unless the user says so. Never type the user's own passwords.
- The sign-in test needs an account that already exists. After sign-up, the test account's password is a throwaway chosen by the assistant (the earlier one was `Tester-Pass-2026!`).

## Audit status
- Round 2 (APIs): `docs/security-audit-2.md`. Findings F2, F3, F5, F6, F7, F8, H1 to H3 are **not fixed**.
- Round 3 (forgot-password): `/home/m-s/audit/out-v3/SECURITY_AUDIT.md` and `FIX_PROMPT.md`. Nothing fixed. Key findings:
  - F1 (High): a stranger who knows an email can replace a pending reset code, burn the per-email limit, or cancel a reset in progress.
  - F2 (Medium): requesting a new code resets the guess counter (about 1,440 guesses a day).
  - F3 (Medium): reset reveals whether an email has an account (timing, and a 500 when mail fails).
  - F4 to F9: email bombing, spoofable IP limits, a code can be redeemed twice in parallel, no "password changed" email, length-only password rule, hardening.
- The user has not yet said "fix" for any of these. Ask before starting. The suggested first batch: do not replace a live pending code, count only failed attempts on email-keyed limits, keep a cumulative failed-attempt counter per account, make code redemption atomic, send the same answer for unknown and known emails without waiting on SMTP.

## Next steps, in order
1. Run the auth test prompt (`docs/auth-test-prompt.md`) in the user's Chrome. Report every result honestly, including failures.
2. If the user agrees, fix the round 3 findings, then re-run tests and the audit.
3. Build the data APIs: products, warehouses, users and salesman invites, using `route()` with roles and a warehouse check, and stripping `purchasePrice` for salesmen. Then the stock ledger (Mongo transactions), sync push/pull, reports, audit log, and connect `/setup` to the server.
4. Deferred: server-confirmed logout (a failed logout request can leave the 30-day session valid), trusted-device list and revoke, enforcing CSP after a signed-in browser pass.

## Before launch
Remove both testing switches. Rotate the Atlas password (it was pasted in chat). Remove the `northstock_test` privilege from the app database user. Set `FIRST_OWNER_EMAIL`, `AUTH_SECRET`, `SMTP_*` in production. Run the full Cloudflare multi-agent audit (the README estimates about $17 to $51).

## Handy facts
- Browser test tool in this repo environment: gstack headless `$B` at `/home/m-s/.claude/skills/gstack/browse/dist/browse`. It writes `.gstack/` into the repo; delete it after use. Refs go stale after navigation, so snapshot again before every fill.
- curl probes to POST routes need `-H 'Content-Type: application/json' -H 'Sec-Fetch-Site: same-origin'` or they get 403.
- Audit copies live outside the repo in `/home/m-s/audit/` (strip `.env*`, `.git`, `.claude`, `.impeccable` before copying).
- Full test list and curl probes: `docs/security-tests.md`.

## Update 2026-12-20: server data APIs, sync, audits

- Server is the source of truth; the browser database is a cache plus an outbox. See `docs/superpowers/specs/2026-12-19-server-data-apis-design.md`.
- Cloudflare audit: 3 runs. Run 3 found only low items, all already in `docs/issues.md` (reset-code lockout, IP spoofing off Vercel, unbounded refused-command storage). Add a TTL on rejected receipts and audit rows, and `TRUSTED_PROXY_HOPS`, before hosting off Vercel.
- Checked 2026-12-21: full suite (30 files, 161 tests), typecheck, lint and build pass; a real sale and an offline sale worked in the browser. Not done: a salesman-view browser check (needs a salesman with a real mailbox).
- Before launch: rotate the Atlas password, drop the `northstock_test` privilege from the app user, set `FIRST_OWNER_EMAIL`, `AUTH_SECRET`, `SMTP_*`, delete the `QA Salesman` test user, remove `OPEN_SIGNUP_FOR_TESTING` and `DISABLE_RATE_LIMITS`.
- Nothing is committed or pushed.

## Update 2026-12-21 (later): loading skeletons, reload role fix, security review

- Loading UI: every route has its own `loading.tsx` using a skeleton shaped like that screen (`src/components/ui/route-skeletons.tsx`, pieces in `skeleton.tsx`). AppShell shows the same skeleton on reload while the session check runs. The scanner and the import panel are lazy-loaded.
- Reload showed the salesman menu: `useSession()` has no role on the server, so it fell back to the lowest role. Fixed with a display-only `ns_role` cookie (set at sign-in and refreshed by `/api/auth/me`, cleared on logout), read by `src/app/(app)/layout.tsx` and passed to AppShell as `initialRole`. It grants nothing; every API still checks the real session.
- Security review (static plus no-cookie and forged-cookie probes): no high-confidence vulnerabilities. Probes returned 401 for no cookie and for a forged cookie, and 403 for a cross-site POST.
- Accepted risk: sign-out leaves the local database on the device (staff are trusted). Unsent changes are never lost: sign-out does not touch the outbox, and `adoptAccount` refuses to wipe while it has items.
- Production notes:
  - Serve over HTTPS only. The `secure` cookie flag is on only when `NODE_ENV` is production.
  - Set `FIRST_OWNER_EMAIL` (production refuses first-owner sign-up without it) and `APP_URL` (invite links otherwise use the request host).
  - Run behind a proxy that sets `x-forwarded-for` (Vercel does). Otherwise per-IP limits can be spoofed; per-email limits still hold.
  - The script CSP in `src/proxy.ts` is report-only. Once the console shows no violations (scanner WASM, service worker, print), switch `HEADER` to `Content-Security-Policy`.
  - Optional: sessions last a fixed 30 days with no idle timeout; shorten it if computers are shared.
  - `pnpm audit --prod` shows one moderate `semver` ReDoS inside `@serwist/turbopack` (build tool, not reachable from user input). Clears on the next Serwist update.
- Committed this session: `feat: add route-shaped loading skeletons and lazy-load scanner and import` and `fix: draw the right role menu on reload using a role hint cookie`. The earlier line "Nothing is committed or pushed" is out of date; nothing is pushed.
- Forgot-password fixes (round 3 F1, F2, F6, part of F7): a waiting reset code is no longer replaced by a stranger (only the browser that asked can ask again); the email-wide request counter on `/api/auth/reset` is replaced by per email+IP limits (1 request per 2 min, 3 an hour, 6 a day) so a stranger only uses up their own allowance; a reset code is single use even in parallel (`consumeOtp` deletes atomically); wrong reset guesses also have a 100-a-day ceiling per email; a reset clears that email's other pending codes. Known trade-off: a stranger can still hold the one reset slot for 10 minutes by asking first, so the real person waits and tries again (their password still works). Not done: F4 mail volume cap and pooled transport, F5 `TRUSTED_PROXY`, F7 "password changed" email and trust-this-device choice, F8 password policy. Same 5-tries-per-new-code pattern still exists on login and signup codes.
