"use client";

import { Logo } from "@/components/brand/logo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { adoptAccount } from "@/db/repositories/users";
import { signIn } from "@/features/auth/session";
import { ApiError, joinWithCode, type JoinResult } from "@/lib/api/auth";
import { homeFor } from "@/lib/permissions/nav";
import { ROLE_LABEL } from "@/lib/permissions/permissions";

/** For people an admin invited: the emailed code and a password they choose, then a short "here is your place" screen. */
export default function Join() {
  const router = useRouter();
  const [joined, setJoined] = useState<JoinResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email")).trim().toLowerCase(), code = String(f.get("otp")).trim(), password = String(f.get("password"));
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter the email address the invite was sent to.");
    if (!/^\d{6}$/.test(code)) return setError("The code is 6 digits.");
    if (password.length < 10) return setError("Use at least 10 characters for the password.");
    setBusy(true); setError("");
    joinWithCode(email, code, password).then(
      async (r) => { signIn(await adoptAccount(r.user)); setJoined(r); },
      (err) => setError(err instanceof ApiError ? err.message : "Something went wrong. Try again."),
    ).finally(() => setBusy(false));
  }

  if (joined) {
    const { user, warehouses } = joined;
    const rows: [string, string][] = [
      ["Role", ROLE_LABEL[user.role]],
      ...(user.jobTitle ? [["Job title", user.jobTitle] as [string, string]] : []),
      ["Works in", user.role === "owner" ? "All warehouses" : warehouses.map((w) => w.name).join(", ")],
      ["Invited by", user.invitedByName],
    ];
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <div className="w-full max-w-sm">
          <Logo size="lg" />
          <h1 className="mt-8 text-3xl font-extrabold tracking-tight">Welcome, {user.name}</h1>
          <p className="mt-1 text-muted">Your account is ready. Here is your place on the team.</p>
          <dl className="mt-6 divide-y divide-border card">
            {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 p-4"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
          </dl>
          <Button size="lg" className="mt-6 w-full" onClick={() => router.replace(homeFor(user.role))}>Start</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm">
        <Logo size="lg" />
        <h1 className="mt-8 text-3xl font-extrabold tracking-tight">Join your team</h1>
        <p className="mt-1 text-muted">Enter the email the invite was sent to, the 6-digit code from that email, and choose a password.</p>
        <form onSubmit={onSubmit} noValidate><fieldset disabled={busy} className="mt-6 min-w-0 space-y-4 border-0 p-0">
          <TextField name="email" type="email" label="Email" autoComplete="email" autoCapitalize="none" autoFocus onChange={() => setError("")} />
          <TextField name="otp" label="Invite code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" onChange={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, ""); setError(""); }} />
          <TextField name="password" type="password" label="Choose a password" autoComplete="new-password" hint="At least 10 characters." onChange={() => setError("")} />
          {error && <p role="alert" className="text-sm font-medium text-maple">{error}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Joining…" : "Join"}</Button>
        </fieldset></form>
        <p className="mt-6 border-t border-border pt-4 text-sm text-muted">
          Already have an account? <Link href="/login" className="font-semibold text-foreground underline underline-offset-2">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
