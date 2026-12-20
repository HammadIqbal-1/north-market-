"use client";

import { Logo } from "@/components/brand/logo";
import { CloudOff, ScanBarcode, Warehouse } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { adoptAccount } from "@/db/repositories/users";
import { signIn } from "@/features/auth/session";
import { ApiError, login, verifyLogin, type ServerUser } from "@/lib/api/auth";
import { homeFor } from "@/lib/permissions/nav";

const FACTS = [
  [Warehouse, "Two warehouses, one count"],
  [ScanBarcode, "Scan, bill, print"],
  [CloudOff, "Works offline"],
] as const;

export default function Login() {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "code">("password");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError("");
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : "Something went wrong. Try again."); }
    setBusy(false);
  }

  async function enter(user: ServerUser) {
    signIn(await adoptAccount(user));
    router.replace(homeFor(user.role));
  }

  function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const mail = String(f.get("email")).trim().toLowerCase(), password = String(f.get("password"));
    if (!mail || !password) return setError("Enter your email and password.");
    void run(async () => {
      const r = await login(mail, password);
      if ("otp" in r) { setEmail(mail); setStep("code"); } else await enter(r.user);
    });
  }

  function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("otp")).trim();
    void run(async () => enter((await verifyLogin(email, code)).user));
  }

  return (
    <main className="grid min-h-dvh md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="relative isolate flex flex-col justify-between gap-10 overflow-hidden bg-chrome p-6 text-chrome-foreground md:p-12">
        {/* Photo: Pexels 4483610 (free to use). Hidden on phones, where the form comes first. */}
        <Image src="/brand/login.jpg" alt="" fill sizes="(min-width: 768px) 45vw, 0px" priority className="-z-20 object-cover brightness-75 max-md:hidden" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-chrome via-chrome/90 to-chrome/75" />
        <Logo size="lg" />
        <div className="max-md:hidden">
          <h2 className="max-w-md text-4xl leading-tight font-extrabold tracking-tight">Know what is on every shelf.</h2>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-chrome-foreground/90">
            {FACTS.map(([Icon, title]) => (
              <li key={title} className="flex items-center gap-2"><Icon aria-hidden className="size-4" />{title}</li>
            ))}
          </ul>
        </div>
        <div className="flex justify-between text-sm text-chrome-foreground/80 max-md:hidden">
          <span>v{process.env.NEXT_PUBLIC_APP_VERSION}</span>
          <span>The North Stock</span>
        </div>
      </section>

      <section className="grid place-items-center p-6 md:p-12">
        <div className="w-full max-w-sm">
          {step === "password" ? (
            <>
              <h1 className="text-3xl font-extrabold tracking-tight">Welcome back</h1>
              <p className="mt-1 text-muted">Sign in to start your day.</p>
              <form key="password-step" onSubmit={onPassword} noValidate><fieldset disabled={busy} className="mt-6 min-w-0 space-y-4 border-0 p-0">
                <TextField name="email" type="email" label="Email" autoComplete="email" autoCapitalize="none" autoFocus onChange={() => setError("")} />
                <TextField name="password" type="password" label="Password" autoComplete="current-password" onChange={() => setError("")} />
                <Link href="/forgot" className="block text-right text-sm font-semibold text-foreground underline underline-offset-2">Forgot password?</Link>
                {error && <p role="alert" className="text-sm font-medium text-maple">{error}</p>}
                <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
              </fieldset></form>
              <ButtonLink href="/join" variant="secondary" size="lg" className="mt-4 w-full">I&apos;m a salesman: join with my invite code</ButtonLink>
              <p className="mt-6 border-t border-border pt-4 text-sm text-muted">
                New here? <Link href="/signup" className="font-semibold text-foreground underline underline-offset-2">Create a new account</Link>
              </p>
            </>
          ) : (
            <>
              <h1 className="text-3xl font-extrabold tracking-tight">Check your email</h1>
              <p className="mt-1 text-muted">This is a new device. We sent a 6-digit code to <span className="font-medium text-foreground">{email}</span>. It expires in 10 minutes.</p>
              <form key="code-step" onSubmit={onCode} noValidate><fieldset disabled={busy} className="mt-6 min-w-0 space-y-4 border-0 p-0">
                <TextField name="otp" label="Code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" autoFocus onChange={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, ""); setError(""); }} />
                {error && <p role="alert" className="text-sm font-medium text-maple">{error}</p>}
                <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Checking…" : "Confirm and sign in"}</Button>
              </fieldset></form>
              <p className="mt-6 border-t border-border pt-4 text-sm text-muted">
                <button type="button" onClick={() => { setStep("password"); setError(""); }} className="font-semibold text-foreground underline underline-offset-2">Use a different account</button>
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
