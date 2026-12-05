"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Check } from "lucide-react";
import Link from "next/link";
import { db } from "@/db/local-db";
import { usePref } from "@/features/settings/prefs";
import { cn } from "@/lib/utils";

/** First-run guide for admins. Each step ticks itself from the data, so any order works, offline too. Gone once the basics exist. */
export function SetupChecklist() {
  const [address] = usePref("shopAddress");
  const counts = useLiveQuery(async () => ({
    warehouses: await db.warehouses.filter((w) => w.active).count(),
    products: await db.products.count(),
    salesmen: await db.users.filter((u) => u.role === "warehouse" && u.active).count(),
  }), []);
  if (!counts) return null;

  const steps = [
    { done: counts.warehouses > 0, title: "Add your warehouses", text: "A name and a short code, like Warehouse 1 (WH1).", href: "/warehouses", cta: "Add warehouse" },
    { done: counts.products > 0, title: "Add your products", text: "Import a file, or add them one by one. Opening stock is counted per warehouse.", href: "/products/import", cta: "Import products" },
    { done: counts.salesmen > 0, title: "Add your salesmen", text: "Give each person their own account and choose their warehouse.", href: "/users", cta: "Add user" },
    { done: address !== "", optional: true, title: "Add shop details for bills", text: "Address and phone printed on every receipt.", href: "/settings", cta: "Open settings" },
  ];
  const required = steps.filter((s) => !s.optional);
  if (required.every((s) => s.done)) return null;
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <section aria-labelledby="setup" className="mt-6 rounded-lg border border-border bg-surface p-4 md:p-5">
      <h2 id="setup" className="text-xl font-extrabold">Let&apos;s set up North Inventory</h2>
      <p className="text-sm text-muted">{doneCount} of {steps.length} done. Do them in any order.</p>
      <progress aria-label="Setup progress" value={doneCount} max={steps.length} className="mt-3 h-2 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-ink [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:bg-ink" />
      <ul className="mt-2 divide-y divide-border">
        {steps.map((s) => (
          <li key={s.title} className="flex items-center gap-3 py-3">
            <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-full", s.done ? "bg-success text-on-accent" : "bg-border")}>{s.done && <Check className="size-4" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{s.title}{s.optional && <span className="ml-2 text-sm font-normal text-muted">optional</span>}</span>
              <span className="block text-sm text-muted">{s.done ? "Done" : s.text}</span>
            </span>
            {!s.done && <Link href={s.href} className="inline-flex h-11 shrink-0 items-center rounded-lg border border-border px-3.5 text-sm font-semibold">{s.cta}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}
