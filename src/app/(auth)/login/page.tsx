"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, CloudOff, ScanBarcode, Warehouse } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { db } from "@/db/local-db";
import { saveUser, UserError } from "@/db/repositories/users";
import { seedDevData } from "@/db/seed";
import { signIn } from "@/features/auth/session";
import { homeFor } from "@/lib/permissions/nav";
import { ROLE_LABEL } from "@/lib/permissions/permissions";
import { userSchema } from "@/lib/validation/user";
import type { AppUser } from "@/types/inventory";

const field = "mt-1.5 h-12 w-full rounded-lg border border-border bg-surface px-3.5 text-base dark:bg-background";
const FACTS = [
  [Warehouse, "Two warehouses, one count"],
  [ScanBarcode, "Scan, bill, print"],
  [CloudOff, "Works offline"],
] as const;

export default function Login() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  useEffect(() => { void seedDevData(); }, []);
  const users = useLiveQuery(() => db.users.filter((u) => u.active).toArray(), []);

  function enter(user: AppUser) {
    signIn(user);
    router.replace(homeFor(user.role));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const username = String(new FormData(e.currentTarget).get("username")).trim().toLowerCase();
    const user = await db.users.where("username").equals(username).first();
    if (!user || !user.active) return setError("We couldn't find an active account with that username.");
    enter(user);
  }

  return (
    <main className="grid min-h-dvh md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="relative isolate flex flex-col justify-between gap-10 overflow-hidden bg-chrome p-6 text-chrome-foreground md:p-12">
        {/* Photo: Pexels 4483610 (free to use). Hidden on phones, where the form comes first. */}
        <Image src="/brand/login.jpg" alt="" fill sizes="(min-width: 768px) 45vw, 0px" priority className="-z-20 object-cover brightness-75 max-md:hidden" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-chrome via-chrome/90 to-chrome/75" />
        <Image src="/brand/north-reversed.svg" alt="North Smart Houses" width={536} height={208} className="h-auto w-44 md:w-56" priority />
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
          <span>North Smart Houses inventory</span>
        </div>
      </section>

      <section className="grid place-items-center p-6 md:p-12">
        <div className="w-full max-w-sm">
          {creating || users?.length === 0 ? (
            <CreateAccount onBack={users?.length ? () => setCreating(false) : undefined} />
          ) : (
            <>
            <h1 className="text-3xl font-extrabold tracking-tight">Welcome back</h1>
            <p className="mt-1 text-muted">Sign in to start your day.</p>

            {users && users.length > 0 && (
              <div className="mt-6">
                <p className="text-sm font-medium">Pick your account</p>
                <ul className="mt-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
                  {users.toSorted((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name)).map((u) => (
                    <li key={u.id}>
                      <button type="button" onClick={() => enter(u)} className="flex min-h-14 w-full items-center gap-3 px-3.5 text-left hover:bg-sand/60">
                        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sand font-bold">{u.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{u.name}</span>
                          <span className="block text-sm text-muted">{ROLE_LABEL[u.role]}</span>
                        </span>
                        <ChevronRight aria-hidden className="size-5 text-muted" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <form onSubmit={onSubmit} className="mt-6">
              <label className="block text-sm font-medium">
                Or type a username
                <input name="username" autoComplete="username" autoCapitalize="none" className={field} onChange={() => setError("")} />
              </label>
              {error && <p role="alert" className="mt-2 text-sm font-medium text-maple">{error}</p>}
              <button type="submit" className="mt-3 h-12 w-full rounded-lg bg-ink font-semibold text-sand hover:bg-ink/90">Sign in</button>
            </form>
            <p className="mt-4 text-sm text-muted">Passwords come with the server. Until then, anyone on this device can pick any account.</p>

              <p className="mt-6 border-t border-border pt-4 text-sm text-muted">
                New here? <button type="button" onClick={() => setCreating(true)} className="font-semibold text-foreground underline underline-offset-2">Create a new account</button>
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

/** Creates an admin account, then starts the first-run setup. */
function CreateAccount({ onBack }: { onBack?: () => void }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const parsed = userSchema.safeParse({ name: f.get("name"), username: f.get("username"), role: "owner", warehouseIds: [] });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      return setErrors({ name: flat.name?.[0] ?? "", username: flat.username?.[0] ?? "" });
    }
    setBusy(true);
    try {
      signIn(await saveUser(parsed.data));
      router.replace("/setup");
    } catch (err) {
      setErrors({ username: err instanceof UserError ? err.message : "Could not create the account. Try again." });
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-3xl font-extrabold tracking-tight">Create your account</h1>
      <p className="mt-1 text-muted">You will be the admin. A short setup follows.</p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <TextField name="name" label="Your name" autoComplete="name" autoFocus error={errors.name} onChange={() => setErrors({})} />
        <TextField name="username" label="Username" hint="You will sign in with this. Letters, numbers, dots, dashes." autoComplete="username" autoCapitalize="none" error={errors.username} onChange={() => setErrors({})} />
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Creating…" : "Create account"}</Button>
      </form>
      {onBack && <p className="mt-6 border-t border-border pt-4 text-sm text-muted">Already have an account? <button type="button" onClick={onBack} className="font-semibold text-foreground underline underline-offset-2">Back to sign in</button></p>}
    </>
  );
}
