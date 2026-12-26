# Open issues and how to fix them

**Status 2026-12-20:** issues 1 to 6 below are fixed, each with a test written first (`auth.test.ts`, `ip.test.ts`, `proxy.test.ts`, `lib/api/auth.test.ts`). Notes on how, and what is left of each:

- 1 Signup code: wrong guesses carry over when a code is re-issued, and a used-up code keeps its old expiry.
- 2 Lockout: the email-wide ceilings on login, verify and reset-confirm now count failures only, and a device the person already trusts skips the login one. Left: a stranger can still make 30 failed logins and block that person's *untrusted* devices for 15 minutes. Reset mail is capped at 12 per inbox per 15 minutes, and 3 per person-and-IP.
- 3 Proxy: no header exemptions, every page request needs the cookie.
- 4 Reset timing: the mail goes out after the response. Left: a few milliseconds for the extra database write on real accounts, far under network noise.
- 5 IP: `x-vercel-forwarded-for` and `x-real-ip` are only trusted when `VERCEL` is set.
- 6 Sign-out: it waits for the server. If that fails the button becomes "Sign out anyway" and explains that the server session stays open until the person signs out again online.

Found by the Cloudflare security audit (run 1, 2026-12-19) and earlier rounds. None is fixed yet. They sit in the sign-in and sign-up code, not in the data APIs, which had their own findings fixed. Severity is the audit's second-check rating.

## 1. First-owner signup code can be guessed across re-issued codes (most serious)

- **Where:** `src/server/otp.ts:20` (`issueOtp`), `src/app/api/auth/register`, `verify`.
- **Problem:** Each re-issue of a signup code resets its attempt counter to 0. The only limits are 30 verify attempts per email per 15 minutes and 10 per email and IP. A stranger can make about 15 guesses per window at a 6-digit code. If the real owner has not finished signing up, the stranger could become the first owner. Odds are about 1 in 66,000 per window, but the prize is the owner account.
- **Fix:**
  1. In `issueOtp`, keep `attempts` while an unexpired challenge exists for the same email and purpose. Only a new challenge after expiry starts at 0.
  2. Lock the challenge after 5 failed attempts in total and make the user wait for expiry.
  3. Bind the signup code to the browser that asked for it with a pending cookie, as login and reset already do.
- **Test first:** request a code 3 times, guess wrongly 5 times in total, and expect the correct code to be refused.

## 2. A stranger can lock someone out of sign-in and password reset

- **Where:** `src/app/api/auth/login/route.ts:13`, `reset/route.ts:12`, `reset/confirm/route.ts:12`, `verify/route.ts:12`.
- **Problem:** The per-email counters (30 per 15 minutes for login, 3 for reset) count every request, before the password is checked. Anyone who knows an email can fill them and block that person.
- **Fix:** Count only failed attempts toward the email-wide ceilings. A request that carries a valid trusted-device cookie or the reset-binding cookie skips the email-wide ceiling. Keep the per-IP counters.
- **Test first:** 30 requests for one email from another IP must not block the real user's correct login from a trusted device.

## 3. The proxy cookie check can be skipped with a prefetch header

- **Where:** `src/proxy.ts:43` (the matcher's `missing` conditions).
- **Problem:** A request that carries the prefetch headers skips the cookie gate, so a signed-out client gets the HTML or RSC shell of protected routes. No data leaks, because every API checks the session, and the audit's second check rated it refuted for the data. It still contradicts the comment at `proxy.ts:10`.
- **Fix:** Remove the `missing` conditions and run the cookie check on every non-public page request, or change the comment to say the gate is a convenience. Prefer the first.
- **Test first:** a page request with the prefetch header and no cookie redirects to `/login`.

## 4. Password reset start leaks whether an account exists through timing

- **Where:** `src/server/auth.ts:88`.
- **Problem:** The mail send is awaited only when the user exists, so the response is slower for real accounts, although the route promises the same answer.
- **Fix:** Always do the same work. Send the mail without awaiting it in both cases, or await a fixed minimum delay in both. Prefer a queue-less fire-and-forget with a fixed minimum response time.
- **Test first:** the timing difference between a known and an unknown email stays under a small bound over several runs, or at least both paths call the same steps.

## 5. IP rate limits can be spoofed when not behind Vercel

- **Where:** `src/server/ip.ts:4` (`clientIp`).
- **Problem:** It trusts the first value of `x-vercel-forwarded-for`, else `x-real-ip`, without checking the request came through Vercel. On any other host an attacker sets the header and gets a fresh bucket every time.
- **Fix:** Trust those headers only when `process.env.VERCEL` is set. Otherwise use the socket address, or the stricter "unknown IP" bucket that already exists. Document this in the launch checklist.
- **Test first:** with `VERCEL` unset, changing `x-real-ip` between requests does not reset the counter.

## 6. A failed logout request leaves the server session valid

- **Where:** `src/components/layout/account-card.tsx:22`, `logout()` in `src/lib/api/auth.ts:28`.
- **Problem:** Sign-out sends the logout request without waiting and swallows any error. If it fails, the local session is cleared but the httpOnly cookie and its row stay valid for up to 30 days, so the device can be re-entered with no password.
- **Fix:** Await `logout()` and show an error on failure. Keep the user on the screen with a retry. If the device is offline, queue the logout and clear the local session only, then retry the request when the device is online. Optionally shorten the session lifetime.
- **Test first:** a failing logout request does not report "signed out" and is retried.

## 7. Minor things seen in the browser test (2026-12-19), not fixed

- **Recent bills ignores the active warehouse.** On the Sales screen the day totals follow the active warehouse but the "Recent bills" list shows bills from all warehouses (`src/components/billing/bill-screen.tsx:44`). Filter it by `warehouse.id`, or label it "all warehouses".
- **A receipt shows a raw user id** under "served by" when an owner opens a salesman's bill (`bill-screen.tsx:96`). Look the name up in `db.users`.
- **Salesman view not tested in a browser.** A salesman has no password until they use Forgot password with a real mailbox, so the cost-price and warehouse-limit checks for that role ran only as automated tests.
- **A real sale and an offline sale were tried on 2026-12-21** and worked (bills S-WH5-0001 online, S-WH5-0002 queued offline then synced; stock in warehouse2.0 went from 12 to 10 for the Hub controller). Return them if that stock should be put back.

## 8. Accepted after audit run 2 (2026-12-20), all low

Fixed in run 2: public auth routes now cap the body at 4 KB; only a wrong code from the browser that asked counts toward the email-wide ceiling; a refused sync command that is resent writes one audit row.

Left on purpose:
- **Reset requests share state per email.** A stranger can make 3 requests and replace the pending reset code, or 12 in 15 minutes and fill the email-wide reset cap (needs 3 or more IPs, each limited to 5). Effect: the real person waits up to 15 minutes. The alternative (keep the first pending code) lets the stranger win the race instead, so neither is better. Fix only if it is seen in practice: add a short per-inbox "mail already sent" note instead of a counter.
- **IP limits behind a proxy that is not Vercel.** Off Vercel the last `x-forwarded-for` entry is used, which is only safe behind exactly one trusted proxy. Set the deployment up that way, or add a `TRUSTED_PROXY_HOPS` setting before hosting elsewhere.
- **No retention on the audit log.** Add a TTL index on `AuditLog` if it grows.

## Order of work

1. Issue 1 (owner takeover), then issue 5 and issue 2, which are small.
2. Issue 6, issue 4, issue 3.
3. After each fix: `pnpm typecheck && pnpm lint && pnpm test`, then the next audit run to confirm the finding is gone.

## Known ceilings in the data APIs (not bugs)

- Two first-ever stock rows created in the same instant can hit a duplicate key. The ledger retries twice, then answers 500 and the client retries.
- Rejected commands each write an audit row and a receipt. A salesman at the rate limit could add up to 6,000 rows a minute. Add a TTL index if that matters.
- Products and warehouses are listed unpaged.
- Catalogue changes sent from a device are last write wins.

## Later idea: admin PIN to approve a refund on the salesman's device

Not built. See "Later: admin PIN override" in `docs/superpowers/specs/2026-12-26-refund-approval-own-bills-design.md`.
