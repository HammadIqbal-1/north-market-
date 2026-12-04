"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, CloudOff, ScanBarcode, Warehouse } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { db } from "@/db/local-db";
import { seedDevData } from "@/db/seed";
import { signIn } from "@/features/auth/session";
import { homeFor } from "@/lib/permissions/nav";
import { ROLE_LABEL } from "@/lib/permissions/permissions";
import type { AppUser } from "@/types/inventory";

const field = "mt-1.5 h-12 w-full rounded-lg border border-border bg-surface px-3.5 text-base dark:bg-background";
const FACTS = [
  [Warehouse, "Two warehouses, one count", "Stock is tracked per warehouse and always adds up."],
  [ScanBarcode, "Scan, bill, print", "A scanner and a printer are all the counter needs."],
  [CloudOff, "Works without internet", "Keep selling offline. Everything syncs when you are back."],
] as const;

export default function Login() {
  const router = useRouter();
  const [error, setError] = useState("");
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
      <section className="flex flex-col justify-between gap-10 bg-chrome p-6 text-chrome-foreground md:p-12">
        <Image src="/brand/north-reversed.svg" alt="North Smart Houses" width={536} height={208} className="h-auto w-44 md:w-56" priority />
        <div className="max-md:hidden">
          <h2 className="max-w-md text-4xl leading-tight font-extrabold tracking-tight">Know what is on every shelf.</h2>
          <ul className="mt-8 space-y-5">
            {FACTS.map(([Icon, title, text]) => (
              <li key={title} className="flex gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-chrome-foreground/10"><Icon aria-hidden className="size-5" /></span>
                <span><span className="block font-semibold">{title}</span><span className="block text-sm text-sage">{text}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-sage max-md:hidden">North Smart Houses inventory</p>
      </section>

      <section className="grid place-items-center p-6 md:p-12">
        <div className="w-full max-w-sm">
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
        </div>
      </section>
    </main>
  );
}
