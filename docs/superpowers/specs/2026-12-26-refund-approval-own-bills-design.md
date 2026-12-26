# Refund approval and own-bills-only (design, approved 2026-12-26)

## Why
A salesman who can refund alone can fake a return and keep the cash. A salesman's device that holds colleagues' sales shows more than the job needs.

## Part 1: a salesman asks, an admin decides

**What happens**
- Salesman scans their own receipt, picks items and a reason, taps "Ask for refund". The screen says "Waiting for admin. Don't give the money yet."
- Nothing moves: no stock change, no refund slip, not counted in any total.
- Admin sees a "Waiting for approval" list at the top of Returns, with a count on the Returns menu item, and taps Approve or Reject.
- Approve: stock returns (unless faulty), totals include it, the salesman can print the slip.
- Reject: it stays in history as "Rejected". Those items can be asked for again.
- An admin's own return works as it does today (approved at once).
- Offline: the salesman's request is queued and sent later. Approving needs internet.

**Rules**
- A return has `status`: `requested`, `approved` or `rejected`, plus `decidedBy` and `decidedAt`. A return with no status (all old ones) is `approved`.
- The server sets the status from the signed-in role. The client can never send it.
- "Already returned" counts `requested` and `approved`, so one item can't be asked for twice.
- Money and stock totals count `approved` only: reports, dashboard pulse, user page, Returns header, bill badges and receipt view.
- New owner-only route `POST /api/returns/[id]` with `{ decision: "approve" | "reject" }`, built with `route()`. One transaction; acts only while the status is still `requested` (two admins can't both decide); writes the movements on approve; bumps `seq`; writes an audit row. A closed warehouse can't take restock, so approve is refused and the admin can reject.
- On the device, a requested return writes the return and its outbox item only: no movement, and it does not mark stock as "unsent" (`dirtyStock`).
- A request the server refuses can be discarded (it never moved stock).
- While a Returns screen is open, it checks for news about every 30 seconds.
- A salesman's return still unsent when this ships arrives as a request. If money was already given, the admin approves it to record it. Nothing is lost.

**Email to admins** (added at approval)
- When the server first accepts a salesman's request, every active admin gets one email: who asked, bill number, amount, reason, and a link to Returns (only when `APP_URL` is set; a link is never built from request headers).
- Sent after the response, so a mail failure never blocks or fails the request. A resent command sends nothing. Capped at 20 an hour per salesman; the waiting list still shows every request.

## Part 2: a salesman's device holds only their own bills
- Server pull, salesman: sale bills where `createdBy` is them (and in their warehouses). Returns they made, plus returns anyone made against their bills, so "already returned" stays right.
- Server push: a salesman can only request a return on their own bill. Another person's bill gets the same answer as a missing one.
- Devices that already hold colleagues' bills are cleaned: a version bump in the `access` stamp runs `refreshAccess` once, which removes other people's synced bills and returns and pulls again. Unsent changes are never removed.
- A colleague's receipt: the screen says the seller or an admin must handle it.

## Not doing
Push alerts, a reject reason, admin editing a request, customer records (the app has none).

## Approaches
1. **Request and approve (chosen).** Safe and clear audit trail. The customer waits, and offline refunds wait for a connection.
2. **Admin PIN on the salesman's device (later).** Instant and works offline, but the check lives on the salesman's own device.
3. **Both.** Most flexible, most work, same PIN weakness.

For a colleague's bill we chose "seller or admin handles it" over an online lookup.

## Later: admin PIN override
Add only if waiting for approval hurts daily work. Prefer checking the PIN on the server (online only), with a rate limit and lockout, and record which admin approved. An offline PIN would need a slow hash stored on the device and can still be guessed by someone who holds it, so decide that risk before building it.

## Checks
- A salesman's request leaves stock and totals unchanged.
- Approving twice moves stock once; a salesman gets 403.
- Rejected frees the quantity.
- Pull hides a colleague's bill in the same warehouse, and includes an admin's return on the salesman's own bill.
- Device cleanup keeps unsent sales.
- Update `docs/roles.md`. Run the full `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
