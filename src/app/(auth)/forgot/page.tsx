"use client";

import { Logo } from "@/components/brand/logo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { adoptAccount } from "@/db/repositories/users";
import { signIn } from "@/features/auth/session";
import { homeFor } from "@/lib/permissions/nav";
import { ApiError, confirmReset, requestReset } from "@/lib/api/auth";

/** Reset a forgotten password: email, then the emailed code with a new password. */
export default function Forgot() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError("");
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : "Something went wrong. Try again."); }
    setBusy(false);
  }

  function onEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const mail = String(new FormData(e.currentTarget).get("email")).trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(mail)) return setError("Enter a valid email address.");
    void run(async () => { await requestReset(mail); setEmail(mail); setStep("code"); });
  }

  function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const code = String(f.get("otp")).trim(), password = String(f.get("password"));
    if (password.length < 10) return setError("Use at least 10 characters for the password.");
    void run(async () => {
      const { user } = await confirmReset(email, code, password);
      signIn(await adoptAccount(user));
      router.replace(homeFor(user.role));
    });
  }

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm">
        <Logo size="lg" />
        {step === "email" ? (
          <>
            <h1 className="mt-8 text-3xl font-extrabold tracking-tight">Reset your password</h1>
            <p className="mt-1 text-muted">Enter your email. If it has an account, we will send a 6-digit code. New here? This is also how you choose your first password.</p>
            <form key="email-step" onSubmit={onEmail} noValidate><fieldset disabled={busy} className="mt-6 min-w-0 space-y-4 border-0 p-0">
              <TextField name="email" type="email" label="Email" autoComplete="email" autoCapitalize="none" autoFocus onChange={() => setError("")} />
              {error && <p role="alert" className="text-sm font-medium text-maple">{error}</p>}
              <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Sending code…" : "Send me a code"}</Button>
            </fieldset></form>
          </>
        ) : (
          <>
            <h1 className="mt-8 text-3xl font-extrabold tracking-tight">Check your email</h1>
            <p className="mt-1 text-muted">If <span className="font-medium text-foreground">{email}</span> has an account, a 6-digit code is on its way. It expires in 10 minutes. Enter it with your new password.</p>
            <form key="code-step" onSubmit={onCode} noValidate><fieldset disabled={busy} className="mt-6 min-w-0 space-y-4 border-0 p-0">
              {/* Gives password managers an account name to fill, so they leave the code box alone. */}
              <input type="email" name="username" value={email} readOnly autoComplete="username" tabIndex={-1} aria-hidden className="sr-only" />
              <TextField name="otp" label="Code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" autoFocus onChange={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, ""); setError(""); }} />
              <TextField name="password" type="password" label="New password" hint="At least 10 characters. You will be signed out everywhere." autoComplete="new-password" onChange={() => setError("")} />
              {error && <p role="alert" className="text-sm font-medium text-maple">{error}</p>}
              <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Saving…" : "Set new password"}</Button>
            </fieldset></form>
          </>
        )}
        <p className="mt-6 border-t border-border pt-4 text-sm text-muted">
          <Link href="/login" className="font-semibold text-foreground underline underline-offset-2">Back to sign in</Link>
        </p>
      </div>
    </main>
  );
}
