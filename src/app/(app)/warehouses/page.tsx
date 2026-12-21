"use client";

import { WarehouseCardsSkeleton } from "@/components/ui/skeleton";
import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import { useRouter } from "next/navigation";
import { Plus, TriangleAlert, Warehouse as WarehouseIcon } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Pager, usePaged } from "@/components/ui/pager";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TextField } from "@/components/ui/field";
import { db } from "@/db/local-db";
import { saveWarehouse, setWarehouseActive, WarehouseError } from "@/db/repositories/warehouses";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { stockReport } from "@/features/reports/reports";
import { formatDateTime, formatTotal } from "@/lib/format";
import { warehouseSchema } from "@/lib/validation/warehouse";
import type { Warehouse } from "@/types/inventory";
import { cn } from "@/lib/utils";

type Form = { id?: string; name: string; code: string } | null;

export default function Warehouses() {
  const router = useRouter();
  const { active, select } = useActiveWarehouse();
  const data = useLiveQuery(async () => {
    const [warehouses, products, stock, transfers] = await Promise.all([db.warehouses.toArray(), db.products.toArray(), db.stock.toArray(), db.transfers.toArray()]);
    const rows = stockReport(products, stock);
    const last = new Map(await Promise.all(warehouses.map(async (w) => [w.id, (await db.movements.where("[warehouseId+clientCreatedAt]").between([w.id, 0], [w.id, Infinity]).last())?.clientCreatedAt] as const)));
    return {
      warehouses: warehouses.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)),
      stats: new Map(warehouses.map((w) => {
        const inW = (r: (typeof rows)[number]) => r.byWarehouse[w.id] ?? 0;
        return [w.id, {
          units: rows.reduce((n, r) => n + inW(r), 0),
          value: rows.reduce((n, r) => n + inW(r) * r.product.purchasePrice, 0),
          low: rows.filter((r) => inW(r) > 0 && inW(r) <= r.product.reorderLevel).length,
          out: rows.filter((r) => inW(r) === 0).length,
          last: last.get(w.id),
          open: transfers.filter((t) => (t.status === "draft" || t.status === "dispatched") && (t.sourceId === w.id || t.destinationId === w.id)).length,
        }];
      })),
    };
  }, []);
  const { items, pager } = usePaged(data?.warehouses);

  const [form, setForm] = useState<Form>(null);
  const [errors, setErrors] = useState<{ name?: string; code?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState<Warehouse | null>(null);
  const [offError, setOffError] = useState<string>();

  const close = () => { setForm(null); setErrors({}); };

  async function submit() {
    if (!form) return;
    const parsed = warehouseSchema.safeParse(form);
    if (!parsed.success) {
      const f = z.flattenError(parsed.error).fieldErrors;
      return setErrors({ name: f.name?.[0], code: f.code?.[0] });
    }
    setBusy(true);
    try {
      await saveWarehouse(parsed.data, form.id);
      close();
    } catch (e) {
      setErrors({ form: e instanceof WarehouseError ? e.message : "Couldn't save on this device. Try again." });
    } finally {
      setBusy(false);
    }
  }

  async function switchOff() {
    if (!off) return;
    setBusy(true);
    try {
      await setWarehouseActive(off.id, false);
      setOff(null);
      setOffError(undefined);
    } catch (e) {
      setOffError(e instanceof WarehouseError ? e.message : "Couldn't save on this device. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title="Warehouses" subtitle="Where your stock lives. Stock is counted per warehouse."
        actions={<Button variant="light" onClick={() => setForm({ name: "", code: "" })}><Plus aria-hidden className="size-5" />Add warehouse</Button>}
        stats={data && [["Active warehouses", String(data.warehouses.filter((w) => w.active).length)], ["Units held", String([...data.stats.values()].reduce((n, s) => n + s.units, 0))],
          ["Stock value", formatTotal([...data.stats.values()].reduce((n, s) => n + s.value, 0))], ["Open transfers", String([...data.stats.values()].reduce((n, s) => n + s.open, 0))]]} />

      {data === undefined ? (
        <WarehouseCardsSkeleton />
      ) : data.warehouses.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-border p-8 text-center text-muted">No warehouses yet. Add the first one to start counting stock.</p>
      ) : (
        <ul className="mt-6 grid gap-4 md:grid-cols-2">
          {items?.map((w) => {
            const s = data.stats.get(w.id)!;
            return (
              <li key={w.id} className={cn("card p-5", !w.active && "opacity-75")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-sand text-ink"><WarehouseIcon aria-hidden className="size-5" /></span>
                    <div className="min-w-0">
                      <h2 className="truncate text-xl font-bold">{w.name}</h2>
                      <p className="text-sm text-muted">Code {w.code}{active?.id === w.id && " · You're working here"}</p>
                    </div>
                  </div>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold", w.active ? "bg-success/15 text-success" : "bg-ink/10 text-muted")}>{w.active ? "Active" : "Inactive"}</span>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[["Units", s.units.toLocaleString()], ["Stock value", formatTotal(s.value)], ["Low", s.low], ["Out", s.out]].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-sm text-muted">{k}</dt>
                      <dd className={cn("text-xl font-extrabold tabular-nums", (k === "Low" || k === "Out") && Number(v) > 0 && "text-maple")}>{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-sm text-muted">{s.last ? `Last stock activity ${formatDateTime(s.last)}` : "No stock activity yet"}</p>
                {s.open > 0 && <p className="mt-3 flex items-center gap-1.5 text-sm text-terracotta"><TriangleAlert aria-hidden className="size-4" />{s.open} {s.open === 1 ? "transfer" : "transfers"} in progress</p>}

                <div className="mt-4 flex flex-wrap gap-2 [&>button]:min-w-24">
                  {w.active && <Button size="sm" onClick={() => { select(w.id); router.push("/inventory"); }}>View stock</Button>}
                  <Button size="sm" variant="secondary" onClick={() => setForm({ id: w.id, name: w.name, code: w.code })}>Rename</Button>
                  {w.active
                    ? <Button size="sm" variant="secondary" onClick={() => { setOffError(undefined); setOff(w); }}>Deactivate</Button>
                    : <Button size="sm" variant="secondary" onClick={() => void setWarehouseActive(w.id, true)}>Reactivate</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pager {...pager} />

      <ConfirmDialog open={form !== null} title={form?.id ? "Rename warehouse" : "Add warehouse"} confirmLabel={form?.id ? "Save" : "Add warehouse"} busy={busy} error={errors.form} onConfirm={() => void submit()} onClose={close}>
        <div className="space-y-3">
          <TextField label="Name" name="name" value={form?.name ?? ""} error={errors.name} onChange={(e) => setForm((f) => f && { ...f, name: e.target.value })} placeholder="e.g. Warehouse 3" />
          <TextField label="Code" name="code" value={form?.code ?? ""} error={errors.code} readOnly={!!form?.id} maxLength={6}
            hint={form?.id ? "The code can't change: it's already printed on bills and transfers." : "Short and unique. It appears in bill numbers, like S-WH3-0001."}
            onChange={(e) => setForm((f) => f && { ...f, code: e.target.value.toUpperCase() })} placeholder="WH3" />
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={off !== null} title={`Deactivate ${off?.name ?? "warehouse"}?`} tone="danger" confirmLabel="Deactivate" busy={busy} error={offError} onConfirm={() => void switchOff()} onClose={() => { setOff(null); setOffError(undefined); }}>
        It will disappear from the warehouse list, bills and transfers. Its history stays, and you can reactivate it later.
      </ConfirmDialog>
    </div>
  );
}
