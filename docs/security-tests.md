# Security tests

What is tested, what each test proves, and how to run it. Written after the 2026-12-16 audit (my own pass plus the Cloudflare `security-audit-skill` static pass).

Run everything: `pnpm typecheck && pnpm lint && pnpm test`
Run only the security tests: `pnpm vitest run src/server src/features/reports`

## 1. Automated tests (17 files, 57 tests in the whole suite)

The server tests that touch the database use a throwaway database, `northstock_test`, never `northstock`. The Atlas user needs `readWrite` on it, and the test empties it collection by collection (`readWrite` cannot drop a database). Without `MONGODB_URI` those tests skip instead of failing.

### `src/server/api-locked.test.ts` (every API is locked)
| Test | Proves |
|---|---|
| every API route is locked unless it is on the public list | Every `route.ts` under `src/app/api` is built with `route()` or `publicRoute()`. A route that is public but not listed in `PUBLIC` fails the build, and so does a bare `export function GET`. Today the only public routes are `auth/login`, `auth/logout`, `auth/register`, `auth/reset`, `auth/reset/confirm`, `auth/verify`. `health` is exempt (no data, no database). |

### `src/server/auth.test.ts` (sign-up, login, codes, limits)
| Test | Proves |
|---|---|
| first owner: wrong code fails, right code creates the owner, a second sign-up is refused | A wrong code is rejected, the right code creates the owner, and once an owner exists nobody else can sign up. |
| login: wrong password is 401, new device needs a code, trusted device skips it | Wrong password and unknown email both give 401. A new device must enter the emailed code. A code without the pending cookie, or with someone else's, is refused and not used up. A trusted device skips the code. A forged device token does not. |
| a code stops working after 5 wrong tries, even if the 6th is correct | Brute-forcing the 6-digit code is capped at 5 tries per code. |
| rate limit trips after max hits | The Mongo-backed limiter returns 429 after the allowed hits. |
| first owner can be restricted to one email, and production fails closed without it | With `FIRST_OWNER_EMAIL` set, only that email (case-insensitive) can start the first sign-up. In production with no value set, nobody can. |
| sign-up takeover: re-registering the owner's email with another password cannot create an account the owner did not choose | If an attacker re-registers the owner's email with their own password, the code in the owner's inbox does not work with the owner's password, so the attacker's account is never created. |
| testing mode: any email can sign up, many times, but a duplicate email is refused; off by default and in production | The `OPEN_SIGNUP_FOR_TESTING` bypass only works when set and never in production. |
| a stale setup lock with no owner does not block sign-up, a fresh one does | A half-finished first sign-up cannot block sign-up forever. |
| reset: unknown email sends nothing, wrong code fails, right code changes the password and signs everyone out | An unknown email sends no mail. A reset code without the browser cookie, or a wrong code, is refused. The right code sets the new password, deletes every session, forgets old trusted devices, and cannot be used twice. |

### `src/server/guard.test.ts` (browser request rules)
| Test | Proves |
|---|---|
| writes need a same-site marker and JSON | POST needs `Sec-Fetch-Site: same-origin`, or a matching `Origin`. `cross-site`, a foreign `Origin`, `Origin: null`, no header at all, and a non-JSON body are all refused. GET is not guarded. |
| client ip prefers platform headers, then the last forwarded entry | `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` entry, then `unknown`. A forged first entry is ignored. |

### `src/server/password.test.ts`
| Test | Proves |
|---|---|
| hash verifies only the right password, and salts differ | scrypt hash round-trips, wrong password and garbage hashes fail, and two hashes of one password differ. |

### `src/features/reports/reports.test.ts` (export safety)
| Test | Proves |
|---|---|
| csv: quotes cells and escapes quotes | Normal CSV quoting works. |
| toCsv neutralises spreadsheet formulas in text but keeps numbers | Text starting with `=`, `+`, `-` or `@` gets a leading apostrophe so Excel does not run it. Numbers such as `-5` stay numbers. |

(The other report tests in that file check totals and filters, not security.)

## 2. Manual probes against a running server

These were run against `localhost:3000` with `curl`. Use `Sec-Fetch-Site: same-origin` on POSTs, because the guard refuses requests with no site marker. None of them create an account or send an email.

```bash
J='Content-Type: application/json'; S='Sec-Fetch-Site: same-origin'
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

code localhost:3000/api/auth/me                                              # 401 no cookie
code -b 'ns_session=forged' localhost:3000/api/auth/me                       # 401 forged cookie
code -X POST -H "$J" -H "$S" -d '{}' localhost:3000/api/auth/login           # 400 empty body
code -X POST -H "$J" -H "$S" -d '{"email":{"$ne":null},"password":"x"}' localhost:3000/api/auth/login   # 400 NoSQL injection object
code -X POST -H "$J" -H "$S" -d '{bad' localhost:3000/api/auth/login         # 400 broken JSON
code -X POST -H "$J" -d '{"email":"a@b.co","password":"wrongwrong"}' localhost:3000/api/auth/login      # 403 no site marker (plain curl)
code -X POST -H "$J" -H 'Sec-Fetch-Site: cross-site' -d '{"email":"a@b.co","password":"wrongwrong"}' localhost:3000/api/auth/login   # 403 cross-site
code -X POST -H "$J" -H 'Origin: https://evil.example' -d '{"email":"a@b.co","password":"wrongwrong"}' localhost:3000/api/auth/login   # 403 foreign origin
code -X POST -H 'Content-Type: application/x-www-form-urlencoded' -H "$S" -d 'email=a@b.co&password=x' localhost:3000/api/auth/login   # 415 not JSON
code -X POST -H "$J" -H "$S" -d '{"email":"a@b.co","password":"wrongwrong"}' localhost:3000/api/auth/login   # 401 wrong credentials
code -X POST -H "$J" -H "$S" -d '{"purpose":"signup","email":"a@b.co","code":"123456"}' localhost:3000/api/auth/verify   # 400 signup needs the password again
code -X POST -H "$J" -H "$S" -d '{"purpose":"new-device","email":"a@b.co","code":"123456"}' localhost:3000/api/auth/verify # 400 no pending cookie
code localhost:3000/api/users                                                # 404 no such route yet
curl -sI localhost:3000/login | grep -iE "x-frame|content-security|x-content-type|referrer|strict-transport|permissions-policy"
curl -sI localhost:3000/api/auth/me | grep -i cache-control                  # no-store
```

Wrong credentials, wrong code, and unknown email all return the same generic message, so the response does not reveal which accounts exist.

```bash
# forgot-password APIs (added 2026-12-17)
code -X POST -H "$J" -H "$S" -d '{"email":"nobody@example.com"}' localhost:3000/api/auth/reset                                   # 200 same answer for unknown email
code -X POST -H "$J" -H "$S" -d '{"email":"nobody@example.com","code":"123456","password":"long-enough-pass"}' localhost:3000/api/auth/reset/confirm   # 400 no pending cookie
code localhost:3000/forgot                                                    # 200 page is open to signed-out users
```

## 3. Checks done by hand, not automated

| Check | How | Result |
|---|---|---|
| Secrets in git history | `git log --all -p -S"<secret fragment>"` for the Atlas password and the SMTP app password | none found |
| Secrets in the audit copy | grep for the URI, SMTP, `AUTH_SECRET` patterns | none (but the first copy held a browser profile, now removed) |
| Dependencies | `pnpm audit --prod` | 1 moderate, in `semver` under `@serwist/turbopack` (build-time, not the running server) |
| Dangerous browser APIs | `grep -rnE "dangerouslySetInnerHTML\|innerHTML\|eval\(\|document.write" src` | one use, the theme script in `layout.tsx`, which now carries the CSP nonce |
| CSP on public pages (production build) | HTML parsed on `/login`, `/signup`, `/offline`; loaded resource origins read in a browser | no inline script without a nonce, no foreign origins, the scanner WASM is served from `/vendor`, the service worker registers |

## 3b. Status of the forgot-password and code-screen work (2026-12-17)

**Done**
- Forgot password: `/forgot` page, `POST /api/auth/reset`, `POST /api/auth/reset/confirm`. The code is tied to the browser that asked (`ns_pending` cookie), is single use, expires in 10 minutes and allows 5 tries.
- A reset signs out every session and forgets trusted devices, then signs this browser in and trusts it (no second code).
- Fixed: the code box on the sign-up, sign-in and reset screens showed the name or email typed in step 1. Cause: React reused the same input between steps. Each step's form now has its own `key`.
- Code boxes are now named `otp` and accept digits only.
- Round 3 Cloudflare-style audit of the reset APIs ran: `/home/m-s/audit/out-v3/SECURITY_AUDIT.md` and `FIX_PROMPT.md`. Nothing is fixed from it yet.

**Being tested right now (not finished)**
- Full flow in a real browser with a temp email (`ramel23991@gogoanim.com`, later `kamax52809@keyoils.com`): sign-up with code, `/setup`, logout, sign-in on a new device with code, wrong password, forgot password, then each API by `curl`.
- Confirmed so far: the empty code box on `/forgot` (headless browser screenshot). Not yet confirmed: sign-up and sign-in code boxes, a real reset email, the sign-up code accepted end to end.
- Seen once, not explained: the sign-up button stayed on "Sending code…" in the headless test browser while `curl` to the same API answered in 3 to 5 seconds. Check it again in a real Chrome.
- Testing with Claude in Chrome failed: the extension tools did not load in the session. Restart Claude Code and retry.
- Each new code request replaces the last one, so use only the newest email.

**Round 3 audit findings (not fixed)**
| # | Finding | Severity |
|---|---|---|
| F1 | A stranger who knows an email can replace a pending reset code, burn the per-email limit, or cancel a reset in progress | High (availability) |
| F2 | Asking for a new code resets the guess counter: about 15 guesses per 15 minutes, about 1,440 a day | Medium |
| F3 | Reset reveals whether an email has an account (timing, and a 500 when mail fails) | Medium |
| F4 | Email bombing and SMTP quota use that also blocks login codes | Medium |
| F5 | IP limits can be spoofed off Vercel | Low to Medium |
| F6 | A code can be redeemed twice in parallel | Low |
| F7 | No "password changed" email; pending login codes survive a reset | Low |
| F8 | Password rule is length only | Low |
| F9 | Hardening: cookie prefixes, body size, email length, SMTP TLS | Low |

## 4. Not covered yet

- **CSP is Report-Only.** Signed-in screens (scanner, receipt printing) have not been loaded with DevTools open. Switch `HEADER` in `src/proxy.ts` to `Content-Security-Policy` only after that is clean.
- **The service worker's API rule** (`NetworkOnly` for `/api/*`) is built into the production bundle but has no automated test. It is off in `next dev`.
- **Trusted-device list and revoke** does not exist yet.
- **Sessions are revoked** on role change, warehouse change and deactivation (`updateUser`, tested). A password change route does not exist yet; it must do the same.
- **Data APIs** exist (section 6). The probes that need real sessions (wrong role, wrong warehouse, malformed body) run as automated route tests, not by hand against a live server.
- **Cost prices** are no longer sent to salesmen: the server omits `purchasePrice` (the device stores 0). Cost prices already in a salesman's browser from older builds are cleared when the device binds to an account (`adoptAccount`).
- **Cloudflare's deeper multi-agent audit** was not run, only its single-pass static read. Run it again before launch.

## 6. Data APIs (added 2026-12-19)

Routes: `GET/POST /api/products`, `PATCH /api/products/:id`, `GET/POST /api/warehouses`, `PATCH /api/warehouses/:id`, `GET/POST /api/users`, `PATCH /api/users/:id` (owner), `POST /api/sync/push`, `GET /api/sync/pull`, `GET /api/inventory/movements` (owner). All are `route()` handlers, JSON only, same-origin only, `Cache-Control: no-store`, bodies capped (100 KB, push 1 MB), Zod `.strict()`.

Probes run against the live dev server (2026-12-19), no session needed:

| Probe | Expected | Result |
| --- | --- | --- |
| GET each route, no cookie | 401 | 401 (5 of 5) |
| GET each route, forged `ns_session` | 401 | 401 (5 of 5) |
| POST `/api/sync/push`, no cookie | 401 | 401 |
| POST `/api/sync/push`, forged cookie, malformed body | 401 (auth before parsing) | 401 |
| POST `/api/products`, `Sec-Fetch-Site: cross-site` | 403 | 403 |
| POST `/api/products`, `text/plain` | 415 | 415 |
| PATCH `/api/users/x`, no cookie | 401 | 401 |

Probes that need a real session run in `src/server/services/*.test.ts` against `northstock_test`: salesman gets 403 on every owner route and on `/api/inventory/movements`; a salesman's push of a purchase, movement, transfer, product, warehouse or a sale in another warehouse is `rejected` while a legal sale in the same batch is accepted; `{"$ne":null}` ids, unknown keys, 51-item batches and 2 MB bodies are 400/413 with no database text; the same transaction id sent three times in parallel changes stock once; two parallel sales for the last unit leave exactly one winner; two owners demoting each other at once leave one owner; a salesman's pull holds no `purchasePrice`, purchase bill, movement, transfer or other warehouse.

Known limits: rejected commands write an audit row and a receipt each (a salesman at the rate limit could add up to 6,000 rows a minute; add a TTL if that matters). Two first-ever stock rows created in the same instant can raise a duplicate-key error that the ledger retries up to twice, then answers 500 so the client retries.

## 5. Before launch

0. **Remove the open sign-up bypass:** delete `OPEN_SIGNUP_FOR_TESTING` from `.env.local`, then delete the `openSignup` function and its two uses in `src/server/auth.ts` (search for `OPEN_SIGNUP_FOR_TESTING`). It is ignored when `NODE_ENV=production`, but must not stay in the code.
0. **Remove the rate-limit bypass:** delete `DISABLE_RATE_LIMITS` from `.env.local`, then delete the one `DISABLE_RATE_LIMITS` line in `limit()` in `src/server/auth.ts` (search the repo for `DISABLE_RATE_LIMITS`). It is already ignored when `NODE_ENV=production`, but it should not stay in the code.
1. Rotate the Atlas database password (it was pasted into a chat).
2. Remove the `northstock_test` privilege from the app database user.
3. Set `FIRST_OWNER_EMAIL`, `AUTH_SECRET`, and the `SMTP_*` values in the production environment.
4. Confirm Atlas network access and backups are set for production.


## Invites (added 2026-12-21)

- `POST /api/auth/join` is the only new public route (listed in `api-locked.test.ts`). It is limited per email+IP (10 per 15 minutes) and counts only wrong codes toward an email-wide ceiling, like login.
- The code is stored as an HMAC and is never in any response, list or log. A response from `/api/users`, `/api/invites` or `/api/auth/join` must not contain it (`users.test.ts`).
- Unknown email, expired, cancelled and locked invites all answer the same as a wrong code (`invites.test.ts`), so the join page cannot be used to learn who was invited.
- Five wrong tries lock an invite. A resend gives a new code and zeroes the tries. A stranger can burn someone's five tries (the admin resends): the same trade-off as reset codes.
- `/api/invites` and `/api/invites/[id]` are admin-only: no cookie 401, salesman 403.
