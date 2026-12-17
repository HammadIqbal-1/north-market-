"use client";

import { Logo } from "@/components/brand/logo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { adoptAccount } from "@/db/repositories/users";
import { signIn } from "@/features/auth/session";
import { ApiError, registerAdmin, verifySignup } from "@/lib/api/auth";

/** Admin sign-up: details, then the emailed code, then the first-run setup. */
export default function Signup() {
  const router = useRouter();
  const [step, setStep] = useState<"details" | "code">("details");
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState<{ name: string; password: string }>({ name: "", password: "" });
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(""); setNote("");
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : "Something went wrong. Try again."); }
    setBusy(false);
  }

  const sendCode = (name: string, mail: string, password: string) =>
    run(async () => { await registerAdmin(name, mail, password); setEmail(mail); setDetails({ name, password }); setStep("code"); });

  function onDetails(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name")).trim(), mail = String(f.get("email")).trim().toLowerCase(), password = String(f.get("password"));
    if (name.length < 2) return setError("Enter your name.");
    if (!/^\S+@\S+\.\S+$/.test(mail)) return setError("Enter a valid email address.");
    if (password.length < 10) return setError("Use at least 10 characters for the password.");
    void sendCode(name, mail, password);
  }

  function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("otp")).trim();
    void run(async () => {
      const { user } = await verifySignup(email, code, details.password);
      signIn(await adoptAccount(user));
      router.replace("/setup");
    });
  }

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm">
        <Logo size="lg" />
        {step === "details" ? (
          <>
            <h1 className="mt-8 text-3xl font-extrabold tracking-tight">Create your account</h1>
            <p className="mt-1 text-muted">You will be the admin. We will email you a code to confirm your address.</p>
            <form key="details-step" onSubmit={onDetails} noValidate><fieldset disabled={busy} className="mt-6 min-w-0 space-y-4 border-0 p-0">
              <TextField name="name" label="Your name" autoComplete="name" autoFocus defaultValue={details.name} onChange={() => setError("")} />
              <TextField name="email" type="email" label="Email" autoComplete="email" autoCapitalize="none" defaultValue={email} onChange={() => setError("")} />
              <TextField name="password" type="password" label="Password" hint="At least 10 characters." autoComplete="new-password" defaultValue={details.password} onChange={() => setError("")} />
              {error && <p role="alert" className="text-sm font-medium text-maple">{error}</p>}
              <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Sending code…" : "Send me a code"}</Button>
            </fieldset></form>
            <p className="mt-6 border-t border-border pt-4 text-sm text-muted">
              Already have an account? <Link href="/login" className="font-semibold text-foreground underline underline-offset-2">Back to sign in</Link>
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-8 text-3xl font-extrabold tracking-tight">Check your email</h1>
            <p className="mt-1 text-muted">We sent a 6-digit code to <span className="font-medium text-foreground">{email}</span>. It expires in 10 minutes.</p>
            <form key="code-step" onSubmit={onCode} noValidate><fieldset disabled={busy} className="mt-6 min-w-0 space-y-4 border-0 p-0">
              <TextField name="otp" label="Code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" autoFocus onChange={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, ""); setError(""); }} />
              {error && <p role="alert" className="text-sm font-medium text-maple">{error}</p>}
              {note && <p role="status" className="text-sm text-muted">{note}</p>}
              <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Checking…" : "Confirm and continue"}</Button>
            </fieldset></form>
            <p className="mt-6 flex justify-between border-t border-border pt-4 text-sm text-muted">
              <button type="button" disabled={busy} onClick={() => void sendCode(details.name, email, details.password).then(() => setNote("A new code is on its way."))} className="font-semibold text-foreground underline underline-offset-2">Send a new code</button>
              <button type="button" onClick={() => { setStep("details"); setError(""); }} className="font-semibold text-foreground underline underline-offset-2">Change email</button>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
