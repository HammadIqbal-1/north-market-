# Prompt: test the full auth flow

Paste everything below into a new Claude Code session opened in this repo, with Chrome running and the Claude in Chrome extension connected.

---

Read `docs/handoff.md` first. Then test the whole auth flow of The North Stock on `http://localhost:3000` (my dev server is already running; do not stop it) in MY Chrome using the Claude in Chrome extension, in new tabs, so I can watch. Do not use a headless browser. If the `mcp__claude-in-chrome__*` tools are not available, stop and tell me; do not fall back silently.

Rules: do not commit, do not push, never print secrets, never type my own passwords. Use the throwaway password `Tester-Pass-2026!` for test accounts. I will paste each emailed code to you in chat, or you may read it from the temp-mail tab I have open. Each new code replaces the previous one, so ask for a code only after the screen says it was sent, and use only the newest email. Test email: `kamax52809@keyoils.com`.

Test, and report pass or fail with a screenshot or the exact text for each:
1. Sign-up at `/signup`: name, email, password, show-password button works. After "Send me a code" the Code box must be EMPTY (not the name, not the email). Enter a wrong code (expect the error), then the right code. Expected: land on `/setup`.
2. Protected screens: in a new tab, open `/dashboard` while signed out in a private window (expect redirect to `/login`). Reload a signed-in page (expect no flash of the wrong screen).
3. Logout from the account card. Expected: straight to `/login`, never the Sales screens. Try again with DevTools network throttled to Slow 3G.
4. Sign-in on a trusted device: sign in again in the same browser. Expected: no code asked (this browser was trusted at sign-up). Then wrong password (expect "Wrong email or password.").
5. Sign-in on a new device: use a private window. Expected: emailed code, the Code box empty, wrong code rejected, right code signs in.
6. Forgot password at `/forgot`: enter the email, the Code box must be empty and the new-password box empty. Try a wrong code, then the right code with a new password (10+ characters, for example `Tester-Pass-2027!`). Expected: signed in straight away, no second code, landing on the dashboard. Then log out and sign in with the new password. Confirm the old password no longer works.
7. Forgot password for an email with no account (`nobody@example.com`): same screen and message as a real one, no error.
8. Sessions after reset: with two browsers signed in, reset the password in one. Expected: the other is signed out on its next request.
9. APIs with `curl` (use `Content-Type: application/json` and `Sec-Fetch-Site: same-origin`): `GET /api/auth/me` with no cookie (401), `POST /api/auth/login` wrong password (401), `POST /api/auth/reset` unknown email (200), `POST /api/auth/reset/confirm` with no cookie (400), `POST /api/auth/verify` with no pending cookie (400), a POST with no `Sec-Fetch-Site` (403), a non-JSON POST (415), `GET /api/users` (404).
10. Note the time the "Sending code…" button takes each time. If it ever hangs longer than 20 seconds, capture the network request and the console, and check the server answer with `curl` to find out whether it is the app, the mail send or the test setup.

At the end write the results into `docs/security-tests.md` section 3b (update "Being tested right now" with what passed and failed), list every bug you found with the file and line, and ask me before fixing anything.
