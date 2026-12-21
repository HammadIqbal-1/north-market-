"use client";

import { LogoMark } from "@/components/brand/logo";
import { useLiveQuery } from "dexie-react-hooks";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ImportPanel } from "@/components/products/lazy-import-panel";
import { Button } from "@/components/ui/button";
import { inputClass, TextField } from "@/components/ui/field";
import { db } from "@/db/local-db";
import { inviteUser } from "@/db/repositories/users";
import { ApiError } from "@/lib/api/auth";
import { saveWarehouse, WarehouseError } from "@/db/repositories/warehouses";
import { usePref, type Prefs } from "@/features/settings/prefs";
import { userSchema } from "@/lib/validation/user";
import { warehouseSchema } from "@/lib/validation/warehouse";

const STEPS = ["Warehouses", "Products", "Team", "Shop details"] as const;

/** Run once, right after the first admin is created. Anything skipped stays on the dashboard checklist. */
export default function Setup() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const userCount = useLiveQuery(() => db.users.count(), []);
  const warehouses = useLiveQuery(() => db.warehouses.filter((w) => w.active).toArray(), []);
  useEffect(() => { if (userCount === 0) router.replace("/login"); }, [userCount, router]);
  if (!warehouses) return null;

  const last = step === STEPS.length - 1;
  const next = () => (last ? router.replace("/dashboard") : setStep(step + 1));
  const canSkip = step > 0;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col p-6 md:py-10">
      <LogoMark className="size-11" />
      <ol aria-label="Setup steps" className="mt-6 flex gap-2">
        {STEPS.map((title, i) => (
          <li key={title} aria-current={i === step ? "step" : undefined} className="flex-1">
            <span className={`block h-1.5 rounded-full ${i <= step ? "bg-ink dark:bg-sand" : "bg-border"}`} />
            <span className={`mt-1.5 block text-xs font-medium ${i === step ? "" : "text-muted max-sm:hidden"}`}>{i + 1}. {title}</span>
          </li>
        ))}
      </ol>

      <div className="mt-8 flex-1">
        {step === 0 && <Warehouses list={warehouses.map((w) => `${w.name} (${w.code})`)} />}
        {step === 1 && <Step title="Bring in your products" text="Add them all at once from a file, or skip and add them one by one later."><ImportPanel wizard /></Step>}
        {step === 2 && <Team warehouses={warehouses} />}
        {step === 3 && <Shop />}
      </div>

      <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-4">
        <Button variant="secondary" onClick={() => setStep(step - 1)} className={step === 0 ? "invisible" : ""}>Back</Button>
        <div className="flex gap-2">
          {canSkip && !last && <Button variant="secondary" onClick={next}>Skip for now</Button>}
          <Button onClick={next} disabled={step === 0 && warehouses.length === 0}>{last ? "Finish and open the app" : "Continue"}</Button>
        </div>
      </div>
    </main>
  );
}

function Step({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <section>
      <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-1 text-muted">{text}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}

const Added = ({ items }: { items: string[] }) => items.length > 0 && (
  <ul className="mb-4 space-y-1.5">
    {items.map((t) => <li key={t} className="flex items-center gap-2 text-sm font-medium"><Check aria-hidden className="size-4 text-success" />{t}</li>)}
  </ul>
);

function Warehouses({ list }: { list: string[] }) {
  const [error, setError] = useState("");
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const p = warehouseSchema.safeParse({ name: f.get("name"), code: f.get("code") });
    if (!p.success) return setError(p.error.issues[0].message);
    try { await saveWarehouse(p.data); form.reset(); setError(""); }
    catch (err) { setError(err instanceof WarehouseError ? err.message : "Could not save the warehouse."); }
  }
  return (
    <Step title="Add your warehouses" text="Stock is counted per warehouse. Give each one a name and a short code, which appears on bill and transfer numbers.">
      <Added items={list} />
      <form onSubmit={add} className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end" noValidate>
        <TextField name="name" label="Name" placeholder="Warehouse 1" autoComplete="off" />
        <TextField name="code" label="Code" placeholder="WH1" autoComplete="off" />
        <Button type="submit" variant="secondary" size="lg">{list.length ? "Add another" : "Add warehouse"}</Button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-maple">{error}</p>}
    </Step>
  );
}

function Team({ warehouses }: { warehouses: { id: string; name: string }[] }) {
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string[]>([]); // invites sent in this setup; people appear in Users once they join
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const p = userSchema.safeParse({ name: f.get("name"), email: f.get("email"), role: "warehouse", warehouseIds: [f.get("warehouse")].filter(Boolean), jobTitle: "" });
    if (!p.success) return setError(p.error.issues[0].message);
    try { await inviteUser(p.data); setSent((x) => [...x, `${p.data.name} (${p.data.email}), invited`]); form.reset(); setError(""); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Could not add this person. Try again."); }
  }
  return (
    <Step title="Add your team" text="Each salesman gets their own account and sells from one warehouse. They never see cost prices.">
      <Added items={sent} />
      <form onSubmit={add} className="grid gap-3 sm:grid-cols-2" noValidate>
        <TextField name="name" label="Name" autoComplete="off" />
        <TextField name="email" label="Email" type="email" autoCapitalize="none" autoComplete="off" />
        <label className="block text-sm font-medium">
          Warehouse
          <select name="warehouse" className={inputClass} defaultValue={warehouses[0]?.id}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
        </label>
        <Button type="submit" variant="secondary" size="lg" className="sm:mt-[1.65rem]">Add salesman</Button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-maple">{error}</p>}
    </Step>
  );
}

function PrefField({ k, label, placeholder }: { k: keyof Prefs; label: string; placeholder: string }) {
  const [value, set] = usePref(k as "shopAddress");
  return <TextField name={k} label={label} placeholder={placeholder} value={value} onChange={(e) => set(e.target.value)} />;
}

function Shop() {
  return (
    <Step title="Your shop details" text="Printed under the logo on every receipt. All optional, and you can change them later in Settings.">
      <div className="space-y-4">
        <PrefField k="shopAddress" label="Address" placeholder="123 Example Street, Toronto, ON" />
        <PrefField k="shopPhone" label="Phone" placeholder="(416) 555-0100" />
        <PrefField k="taxNumber" label="Tax number" placeholder="e.g. 123456789 RT0001" />
      </div>
    </Step>
  );
}
