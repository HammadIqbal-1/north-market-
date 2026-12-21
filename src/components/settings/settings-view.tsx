"use client";

import { Database, Download, Moon, Palette, Receipt, RefreshCw, ScanLine, Smartphone, Sun, TriangleAlert, Volume2, Warehouse, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { Connection } from "@/hooks/use-connection";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The whole Settings screen, with no data fetching of its own: the page passes it real values.
 */
const SECTIONS: [string, string, LucideIcon][] = [["appearance", "Appearance", Palette], ["bills", "Bills", Receipt], ["scanning", "Scanning", ScanLine], ["warehouse", "Warehouse", Warehouse], ["issues", "Sync issues", TriangleAlert], ["data", "Data on this device", Database], ["about", "App and account", Smartphone]];
const MB = 1024 * 1024;

function Section({ id, title, intro, icon: Icon, children }: { id: string; title: string; intro?: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-4">
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl bg-chrome text-coral"><Icon className="size-5" /></span>
        <div className="min-w-0">
          <h2 id={`${id}-h`} className="text-xl font-extrabold tracking-tight">{title}</h2>
          {intro && <p className="mt-0.5 max-w-prose text-sm text-muted">{intro}</p>}
        </div>
      </div>
      <div className="mt-4 divide-y divide-border overflow-hidden card">{children}</div>
    </section>
  );
}

const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="flex min-h-16 items-center justify-between gap-4 px-4 py-3 md:px-5">
    <span className="block min-w-0"><span className="block font-medium">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
    {children}
  </div>
);

const Stat = ({ label, children, warn }: { label: string; children: ReactNode; warn?: boolean }) => (
  <div className="min-w-0 rounded-2xl bg-background p-4">
    <p className="text-sm text-muted">{label}</p>
    <p className={cn("mt-1 truncate text-2xl font-extrabold tabular-nums", warn && "text-terracotta")}>{children}</p>
  </div>
);

const inputCls = "mt-1.5 h-11 w-full rounded-lg border border-border bg-background px-3 text-base font-normal";

function Field({ label, hint, placeholder, multiline, value, onChange }: { label: string; hint?: string; placeholder?: string; multiline?: boolean; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      {multiline
        ? <textarea rows={2} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "h-auto py-2.5")} />
        : <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={inputCls} />}
      {hint && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
}

const Chip = ({ tone, children }: { tone: "ok" | "warn" | "bad"; children: ReactNode }) => (
  <span className="inline-flex items-center gap-2 rounded-full bg-chrome-foreground/10 px-3 py-1.5 text-sm font-semibold">
    <span aria-hidden className={cn("size-2 rounded-full", tone === "ok" ? "bg-coral" : tone === "warn" ? "bg-terracotta" : "bg-maple")} />{children}
  </span>
);

export interface SettingsViewProps {
  initials: string; name: ReactNode; roleLabel: string; warehouseName?: string;
  connection: Connection; waiting?: number; offlineReady: boolean | null;
  dark: boolean; onDark: (dark: boolean) => void;
  prefs: { shopAddress: string; shopPhone: string; taxNumber: string; receiptFooter: string };
  onPref: (k: "shopAddress" | "shopPhone" | "taxNumber" | "receiptFooter", v: string) => void;
  sound: boolean; onSound: (on: boolean) => void; onTestSound: () => void;
  warehouses: { id: string; name: string }[]; activeId: string; onWarehouse: (id: string) => void;
  failed: { id: string; what: string; reason: string; at: number; kind: string }[]; discardError: string;
  onDiscard: (id: string) => void; onRetry: () => void;
  counts?: { products: number; bills: number; movements: number };
  storage: { used: number; quota: number } | null; canBackup: boolean; onBackup: () => void;
  app: { installed: boolean; offline: boolean } | null;
  syncing: boolean; onSync: () => void; account: ReactNode;
}

export function SettingsView(p: SettingsViewProps) {
  return (
    <div className="mx-auto max-w-6xl">
      <header className="dash-hero p-5 md:p-8">
        <div className="relative flex flex-wrap items-center gap-4 md:gap-5">
          <span aria-hidden className={"grid size-16 shrink-0 place-items-center rounded-full bg-coral text-2xl font-extrabold text-on-coral md:size-20 md:text-3xl"}>{p.initials}</span>
          <div className="min-w-0 flex-1">
            <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Settings</h1>
            <p className="mt-1 truncate opacity-80">{p.name} · {p.roleLabel}{p.warehouseName ? ` · ${p.warehouseName}` : ""}</p>
            <p className="text-sm opacity-60">These apply to this computer or phone only.</p>
          </div>
          <Button variant="light" onClick={p.onSync} disabled={p.syncing}><RefreshCw aria-hidden className={cn("size-4", p.syncing && "animate-spin motion-reduce:animate-none")} />{p.syncing ? "Syncing…" : "Sync now"}</Button>
        </div>
        <div className="relative mt-5 flex flex-wrap gap-2 border-t border-chrome-foreground/20 pt-5">
          <Chip tone={p.connection === "online" ? "ok" : p.connection === "offline" ? "bad" : "warn"}><span className="capitalize">{p.connection}</span></Chip>
          <Chip tone={!p.waiting ? "ok" : "warn"}>{p.waiting === undefined ? "Checking…" : p.waiting === 0 ? "All synced" : `${p.waiting} waiting to sync`}</Chip>
          <Chip tone={p.offlineReady ? "ok" : "warn"}>{p.offlineReady ? "Works offline" : "Offline mode not ready"}</Chip>
        </div>
      </header>

      <div className="mt-8 grid gap-8 md:grid-cols-[13rem_1fr]">
        <nav aria-label="Settings sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 md:sticky md:top-0 md:mx-0 md:flex-col md:self-start md:overflow-visible md:px-0">
          {SECTIONS.map(([id, label, Icon]) => (
            <a key={id} href={`#${id}`} className="flex h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-sm font-medium whitespace-nowrap text-muted hover:bg-sand hover:text-ink">
              <Icon aria-hidden className="size-4" />{label}
            </a>
          ))}
        </nav>

        <div className="space-y-10 pb-6">
          <Section id="appearance" title="Appearance" icon={Palette} intro="Dark is easier on the eyes in a dim warehouse or at night.">
            <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3 p-4 md:p-5">
              {([[false, "Light", Sun, "light"], [true, "Dark", Moon, "dark"]] as const).map(([value, label, Icon, scope]) => (
                <button key={label} type="button" role="radio" aria-checked={p.dark === value} onClick={() => p.onDark(value)}
                  className={cn("rounded-2xl border-2 p-2 text-left transition-colors", p.dark === value ? "border-coral" : "border-border hover:border-muted")}>
                  <span aria-hidden className={cn(scope, "block rounded-xl border border-border bg-background p-3")}>
                    <span className="block h-2 w-12 rounded-full bg-ink" />
                    <span className="mt-2 block space-y-1.5 rounded-lg bg-surface p-2 shadow-sm"><span className="block h-1.5 w-full rounded-full bg-sand" /><span className="block h-1.5 w-2/3 rounded-full bg-sand" /></span>
                    <span className="mt-2 block h-4 w-14 rounded-full bg-coral" />
                  </span>
                  <span className="mt-2 flex items-center gap-2 px-1 font-semibold"><Icon aria-hidden className="size-4" />{label}{p.dark === value && <span className="ml-auto text-sm font-medium text-success">On</span>}</span>
                </button>
              ))}
            </div>
          </Section>

          <Section id="bills" title="Bills" icon={Receipt} intro="Printed under the logo on every sales receipt. Leave a line empty to leave it off. Changes save as you type.">
            <div className="grid gap-6 p-4 md:grid-cols-[1fr_15rem] md:p-5">
              <div className="space-y-4">
                <Field label="Address" placeholder={"123 Example Street\nToronto, ON"} multiline value={p.prefs.shopAddress} onChange={(v) => p.onPref("shopAddress", v)} />
                <Field label="Phone" placeholder="(416) 555-0100" value={p.prefs.shopPhone} onChange={(v) => p.onPref("shopPhone", v)} />
                <Field label="Tax number" hint="Shown as “Tax no. …”." placeholder="e.g. 123456789 RT0001" value={p.prefs.taxNumber} onChange={(v) => p.onPref("taxNumber", v)} />
                <Field label="Thank-you line" hint="Replaces “Thank you for shopping with us.”" placeholder="Thank you for shopping with North Smart Houses." value={p.prefs.receiptFooter} onChange={(v) => p.onPref("receiptFooter", v)} />
              </div>
              {/* Paper stays light in dark mode, like the real receipt. */}
              <div aria-hidden className="light mx-auto h-fit w-full max-w-60 rotate-1 rounded-sm bg-surface p-4 text-center text-xs text-ink shadow-lg ring-1 ring-border md:mx-0">
                <p className="text-sm font-extrabold">The North Stock</p>
                {p.prefs.shopAddress && <p className="mt-1 whitespace-pre-line">{p.prefs.shopAddress}</p>}
                {p.prefs.shopPhone && <p>{p.prefs.shopPhone}</p>}
                {p.prefs.taxNumber && <p>Tax no. {p.prefs.taxNumber}</p>}
                <div className="my-3 border-t border-dashed border-border" />
                <p className="flex justify-between"><span>2 × Smart plug</span><span className="tabular-nums">{formatMoney(29.98)}</span></p>
                <p className="mt-1 flex justify-between font-bold"><span>Total</span><span className="tabular-nums">{formatMoney(29.98)}</span></p>
                <div className="my-3 border-t border-dashed border-border" />
                <p>{p.prefs.receiptFooter || "Thank you for shopping with us."}</p>
              </div>
            </div>
          </Section>

          <Section id="scanning" title="Scanning" icon={ScanLine}>
            <Row label="Scan sound" hint="A short beep when a scan works, a low tone when it doesn't.">
              <span className="flex items-center gap-3">
                <Button size="sm" variant="secondary" onClick={p.onTestSound}><Volume2 aria-hidden className="size-4" />Test</Button>
                <Switch checked={p.sound} onChange={p.onSound} label="Scan sound" />
              </span>
            </Row>
          </Section>

          <Section id="warehouse" title="Warehouse" icon={Warehouse}>
            <Row label="Working in" hint="Sales, purchases and stock changes use this warehouse.">
              <select aria-label="Active warehouse" value={p.activeId} onChange={(e) => p.onWarehouse(e.target.value)} className="h-11 rounded-lg border border-border bg-background px-3 font-medium">
                {p.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Row>
          </Section>

          <Section id="issues" title="Sync issues" icon={TriangleAlert} intro="Changes the server refused. They stay here, nothing is lost. Fix the cause (for example add the missing stock), then retry.">
            {p.failed.length > 0 ? (
              <>
                {p.failed.map((f) => (
                  <Row key={f.id} label={f.what} hint={f.reason}>
                    <span className="flex items-center gap-3">
                      <span className="text-sm text-muted">{new Date(f.at).toLocaleDateString()}</span>
                      {(f.kind === "warehouse" || f.kind === "product") && <Button size="sm" variant="secondary" onClick={() => p.onDiscard(f.id)}>Discard</Button>}
                    </span>
                  </Row>
                ))}
                {p.discardError && <p role="alert" className="px-5 py-2 text-sm text-maple">{p.discardError}</p>}
                <Row label={`${p.failed.length} ${p.failed.length === 1 ? "change" : "changes"} waiting`}><Button variant="secondary" onClick={p.onRetry}>Retry all</Button></Row>
              </>
            ) : <p className="px-5 py-4 text-sm text-muted">Nothing needs attention.</p>}
          </Section>

          <Section id="data" title="Data on this device" icon={Database} intro="North works offline, so your records live here first and are sent to the server when you're connected.">
            <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4 md:p-5">
              <Stat label="Waiting to sync" warn={!!p.waiting}>{p.waiting ?? "–"}</Stat>
              <Stat label="Products">{p.counts?.products ?? "–"}</Stat>
              <Stat label="Bills">{p.counts?.bills ?? "–"}</Stat>
              <Stat label="Stock movements">{p.counts?.movements ?? "–"}</Stat>
            </div>
            {p.storage && p.storage.quota > 0 && (
              <div className="px-4 py-4 md:px-5">
                <div className="flex items-baseline justify-between gap-3"><span className="font-medium">Storage used</span><span className="text-sm text-muted">{(p.storage.used / MB).toFixed(1)} MB of {Math.round(p.storage.quota / MB).toLocaleString()} MB</span></div>
                <div role="progressbar" aria-label="Storage used" aria-valuenow={Math.round((p.storage.used / p.storage.quota) * 100)} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-2.5 overflow-hidden rounded-full bg-background">
                  <div className="h-full rounded-full bg-coral" style={{ width: `${Math.max(2, (p.storage.used / p.storage.quota) * 100)}%` }} />
                </div>
              </div>
            )}
            {p.canBackup && (
              <Row label="Download a backup" hint="One file with products, stock, bills, transfers and accounts from this device. Photos aren't included.">
                <Button variant="secondary" onClick={p.onBackup}><Download aria-hidden className="size-4" />Download</Button>
              </Row>
            )}
          </Section>

          <Section id="about" title="App and account" icon={Smartphone}>
            <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4 md:p-5">
              <Stat label="Connection"><span className={cn("capitalize", p.connection === "online" ? "text-success" : "text-terracotta")}>{p.connection}</span></Stat>
              <Stat label="Works offline">{p.app === null ? "…" : p.app.offline ? "Ready" : "Not yet"}</Stat>
              <Stat label="Installed as an app">{p.app === null ? "…" : p.app.installed ? "Yes" : "In browser"}</Stat>
              <Stat label="Version">0.1.0</Stat>
            </div>
            <p className="px-5 py-3 text-sm text-muted">{p.app === null ? "Checking offline support…" : p.app.offline ? "Everything you need keeps working without internet." : "Offline mode switches on in the installed or production build."}</p>
            {p.account}
          </Section>
        </div>
      </div>
    </div>
  );
}
