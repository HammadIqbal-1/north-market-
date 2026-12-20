"use client";

import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, Moon, Sun, Volume2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { db } from "@/db/local-db";
import { listFailed } from "@/db/repositories/outbox";
import { discardFailed, retryFailed, syncNow } from "@/features/sync/engine";
import { ROLE_LABEL } from "@/lib/permissions/permissions";
import { useCan, useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { usePref, type Prefs } from "@/features/settings/prefs";
import { useDarkMode } from "@/features/settings/theme";
import { useConnection } from "@/hooks/use-connection";
import { beep } from "@/lib/beep";
import { download } from "@/lib/download";
import { cn } from "@/lib/utils";

const SECTIONS = [["appearance", "Appearance"], ["bills", "Bills"], ["scanning", "Scanning"], ["warehouse", "Warehouse"], ["issues", "Sync issues"], ["data", "Data on this device"], ["about", "App and account"]] as const;

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-4">
      <h2 id={`${id}-h`} className="text-xl font-bold tracking-tight">{title}</h2>
      {intro && <p className="mt-0.5 text-sm text-muted">{intro}</p>}
      <div className="mt-3 divide-y divide-border overflow-hidden card">{children}</div>
    </section>
  );
}

const Row = ({ label, hint, children, stack }: { label: string; hint?: string; children: ReactNode; stack?: boolean }) => (
  <div className={cn("gap-3 px-4 py-3", stack ? "block" : "flex min-h-16 items-center justify-between gap-4")}>
    <span className="block min-w-0"><span className="block font-medium">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
    {stack ? <div className="mt-2">{children}</div> : children}
  </div>
);

const inputCls = "h-11 w-full rounded-lg border border-border bg-background px-3 text-base";

function TextPref({ k, label, hint, placeholder, multiline }: { k: keyof Prefs; label: string; hint?: string; placeholder?: string; multiline?: boolean }) {
  const [value, set] = usePref(k as "shopAddress");
  return (
    <Row label={label} hint={hint} stack>
      {multiline
        ? <textarea aria-label={label} rows={2} value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} className={cn(inputCls, "h-auto py-2.5")} />
        : <input aria-label={label} value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} className={inputCls} />}
    </Row>
  );
}

const MB = 1024 * 1024;

/** Everything on this device, as one file. Photos are left out (they're large); the server will hold them. */
async function downloadBackup() {
  const [products, warehouses, stock, movements, bills, returns, transfers, users] = await Promise.all([
    
    db.products.toArray(), db.warehouses.toArray(), db.stock.toArray(), db.movements.toArray(), db.bills.toArray(), db.returns.toArray(), db.transfers.toArray(), db.users.toArray(),
  ]);
  const data = { app: "north-inventory", exportedAt: new Date().toISOString(), products: products.map((p) => ({ ...p, image: undefined })), warehouses, stock, movements, bills, returns, transfers, users };
  download(`north-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
}

export default function Settings() {
  const { name, role } = useSession();
  const canBackup = useCan("bills"); // a backup holds every user's bills
  const [dark, setDark] = useDarkMode();
  const [sound, setSound] = usePref("scanSound");
  const { warehouses, active, select } = useActiveWarehouse();
  const connection = useConnection();
  const [storage, setStorage] = useState<{ used: number; quota: number } | null>(null);
  const [app, setApp] = useState<{ installed: boolean; offline: boolean } | null>(null);

  const counts = useLiveQuery(async () => ({
    products: await db.products.count(), bills: await db.bills.count(), movements: await db.movements.count(),
    waiting: await db.outbox.where("state").anyOf("pending", "syncing", "failed").count(),
  }), []);

  const failed = useLiveQuery(listFailed, []);
  const [discardError, setDiscardError] = useState("");

  useEffect(() => {
    void Promise.resolve(navigator.storage?.estimate?.()).then((e) => {
      if (e) setStorage({ used: e.usage ?? 0, quota: e.quota ?? 0 });
      setApp({ installed: matchMedia("(display-mode: standalone)").matches, offline: !!navigator.serviceWorker?.controller });
    });
  }, []);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title="Settings" subtitle="These apply to this computer or phone only." />

      <div className="mt-6 grid gap-8 md:grid-cols-[12rem_1fr]">
        <nav aria-label="Settings sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 md:sticky md:top-0 md:mx-0 md:flex-col md:self-start md:overflow-visible md:px-0">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="flex h-10 shrink-0 items-center rounded-lg px-3 text-sm font-medium whitespace-nowrap text-muted hover:bg-sand hover:text-ink">{label}</a>
          ))}
        </nav>

        <div className="space-y-10 pb-6">
          <Section id="appearance" title="Appearance">
            <Row label="Dark mode" hint="Easier on the eyes in a dim warehouse or at night.">
              <Switch checked={dark} onChange={setDark} label="Dark mode" icon={dark ? <Moon aria-hidden className="size-3.5" /> : <Sun aria-hidden className="size-3.5" />} />
            </Row>
          </Section>

          <Section id="bills" title="Bills" intro="Printed under the logo on every sales receipt. Leave a line empty to leave it off.">
            <TextPref k="shopAddress" label="Address" placeholder={"123 Example Street\nToronto, ON"} multiline />
            <TextPref k="shopPhone" label="Phone" placeholder="(416) 555-0100" />
            <TextPref k="taxNumber" label="Tax number" hint="Shown as “Tax no. …”." placeholder="e.g. 123456789 RT0001" />
            <TextPref k="receiptFooter" label="Thank-you line" hint="Replaces “Thank you for shopping with us.”" placeholder="Thank you for shopping with North Smart Houses." />
            <p className="px-4 py-3 text-sm text-muted">Open any bill from Sales → Recent bills to see these lines. They save as you type.</p>
          </Section>

          <Section id="scanning" title="Scanning">
            <Row label="Scan sound" hint="A short beep when a scan works, a low tone when it doesn't.">
              <span className="flex items-center gap-3">
                <Button size="sm" variant="secondary" onClick={() => { if (!sound) setSound(true); setTimeout(() => beep(true), 0); }}><Volume2 aria-hidden className="size-4" />Test</Button>
                <Switch checked={sound} onChange={setSound} label="Scan sound" />
              </span>
            </Row>
          </Section>

          <Section id="warehouse" title="Warehouse">
            <Row label="Working in" hint="Sales, purchases and stock changes use this warehouse.">
              <select aria-label="Active warehouse" value={active?.id ?? ""} onChange={(e) => select(e.target.value)} className="h-11 rounded-lg border border-border bg-background px-3 font-medium">
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Row>
          </Section>

          <Section id="issues" title="Sync issues" intro="Changes the server refused. They stay here, nothing is lost. Fix the cause (for example add the missing stock), then retry.">
            {failed && failed.length > 0 ? (
              <>
                {failed.map((f) => (
                  <Row key={f.id} label={f.what} hint={f.reason}>
                    <span className="flex items-center gap-3">
                      <span className="text-sm text-muted">{new Date(f.at).toLocaleDateString()}</span>
                      {(f.kind === "warehouse" || f.kind === "product") && (
                        <Button size="sm" variant="secondary" onClick={() => void discardFailed(f.id).then(() => setDiscardError(""), (e: Error) => setDiscardError(e.message))}>Discard</Button>
                      )}
                    </span>
                  </Row>
                ))}
                {discardError && <p role="alert" className="px-4 py-2 text-sm text-maple">{discardError}</p>}
                <Row label={`${failed.length} ${failed.length === 1 ? "change" : "changes"} waiting`}><Button variant="secondary" onClick={() => void retryFailed().then(syncNow)}>Retry all</Button></Row>
              </>
            ) : <p className="px-4 py-3 text-sm text-muted">Nothing needs attention.</p>}
          </Section>

          <Section id="data" title="Data on this device" intro="North works offline, so your records live here first and are sent to the server when you're connected.">
            <Row label="Waiting to sync" hint="Changes saved here that the server hasn't received yet."><span className="text-xl font-extrabold tabular-nums">{counts?.waiting ?? "–"}</span></Row>
            <Row label="Stored here"><span className="text-right text-sm text-muted">{counts ? `${counts.products} products · ${counts.bills} bills · ${counts.movements} stock movements` : "…"}</span></Row>
            {storage && storage.quota > 0 && (
              <Row label="Storage used" hint={`${(storage.used / MB).toFixed(1)} MB of ${Math.round(storage.quota / MB).toLocaleString()} MB available`}>
                <span className="h-2 w-28 overflow-hidden rounded-full bg-sand"><span className="block h-full rounded-full bg-ink" style={{ width: `${Math.max(2, (storage.used / storage.quota) * 100)}%` }} /></span>
              </Row>
            )}
            {canBackup && (
              <Row label="Download a backup" hint="One file with products, stock, bills, transfers and accounts from this device. Photos aren't included.">
                <Button variant="secondary" onClick={() => void downloadBackup()}><Download aria-hidden className="size-4" />Download</Button>
              </Row>
            )}
          </Section>

          <Section id="about" title="App and account">
            <Row label="Connection"><span className={cn("font-medium capitalize", connection === "online" ? "text-success" : "text-terracotta")}>{connection}</span></Row>
            <Row label="Works offline" hint={app?.offline ? undefined : "Switches on in the installed or production build."}><span className={cn("font-medium", app?.offline ? "text-success" : "text-muted")}>{app === null ? "…" : app.offline ? "Ready" : "Not yet"}</span></Row>
            <Row label="Installed as an app"><span className="font-medium text-muted">{app === null ? "…" : app.installed ? "Yes" : "Running in the browser"}</span></Row>
            <Row label="Signed in as"><span className="text-muted">{name} · {ROLE_LABEL[role]}</span></Row>
            <Row label="Version"><span className="text-muted">The North Stock 0.1.0</span></Row>
          </Section>
        </div>
      </div>
    </div>
  );
}
