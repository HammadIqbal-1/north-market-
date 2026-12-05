"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { db } from "@/db/local-db";
import { importProducts, removeAllProducts, type ImportResult } from "@/db/repositories/import";
import { useSession } from "@/features/auth/session";
import { parseFile } from "@/features/import/parse";
import { buildDrafts, failedCsv, type DraftRow, type RowStatus } from "@/features/import/rows";
import { cn } from "@/lib/utils";

const LABEL: Record<RowStatus, string> = { ready: "Ready", note: "Ready, with a note", exists: "Skipped", error: "Cannot import" };
const TONE: Record<RowStatus, string> = { ready: "text-success", note: "text-ink", exists: "text-muted", error: "text-maple" };

/** The import screen. `wizard` drops the page header and the Start over section, for use inside first-run setup. */
export function ImportPanel({ wizard = false }: { wizard?: boolean }) {
  const { id: userId, role } = useSession();
  const warehouses = useLiveQuery(() => db.warehouses.filter((w) => w.active).toArray(), []);
  const productCount = useLiveQuery(() => db.products.count(), []);
  const [drafts, setDrafts] = useState<DraftRow[]>();
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult>();
  const [confirmRemove, setConfirmRemove] = useState(false);

  if (role !== "owner") return <p className="text-muted">Only admins can import products.</p>;

  async function onFile(file: File | undefined) {
    setError(""); setResult(undefined); setDrafts(undefined);
    if (!file || !warehouses) return;
    try {
      const table = await parseFile(file);
      const skus = new Set((await db.products.toArray()).map((p) => p.sku.toLowerCase()));
      const built = buildDrafts(table, warehouses, skus);
      setMissing(built.missing);
      setDrafts(built.drafts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This file could not be read.");
    }
  }

  async function run() {
    if (!drafts) return;
    setBusy(true);
    try { setResult(await importProducts(drafts, userId)); setDrafts(undefined); }
    finally { setBusy(false); }
  }

  function downloadFailed(rows: ImportResult["failed"]) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([failedCsv(rows)], { type: "text/csv" }));
    a.download = "rows-not-imported.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const count = (s: RowStatus) => drafts?.filter((d) => d.status === s).length ?? 0;
  const importable = count("ready") + count("note");

  return (
    <div className={wizard ? "" : "mx-auto max-w-4xl"}>
      {!wizard && (
        <>
          <Link href="/products" className="text-sm text-muted">← Products</Link>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Import products</h1>
        </>
      )}
      <p className="mt-1 text-muted">Upload an .xlsx, .csv or .xml file. It is read on this device, so it works offline. Nothing is saved until you press Import.</p>
      <p className="mt-2 text-sm text-muted">Columns: Name and SKU (required), Barcode, Category, Cost, Price, Low-stock level, and one quantity column per warehouse named after it (for example “WH1”). Products whose SKU already exists are skipped.</p>

      <label className="mt-5 block text-sm font-medium">
        Choose a file
        <input type="file" accept=".xlsx,.csv,.xml" onChange={(e) => void onFile(e.target.files?.[0])} className="mt-1.5 block w-full rounded-lg border border-border bg-surface p-2.5 text-base" />
      </label>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-maple">{error}</p>}

      {drafts && (
        <section className="mt-6" aria-live="polite">
          {missing.length > 0 && <p role="alert" className="mb-3 text-sm font-medium text-maple">No column found for: {missing.join(", ")}. Check the first row of your file.</p>}
          <p className="font-semibold">{drafts.length} rows: {importable} can be imported, {count("exists")} skipped, {count("error")} cannot be imported.</p>
          <div className="mt-3 max-h-96 overflow-auto rounded-lg border border-border bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 border-b border-border bg-surface text-muted"><tr><th className="p-2.5">Row</th><th className="p-2.5">Name</th><th className="p-2.5">SKU</th><th className="p-2.5">Result</th></tr></thead>
              <tbody className="divide-y divide-border">
                {drafts.slice(0, 200).map((d) => (
                  <tr key={d.line}>
                    <td className="p-2.5">{d.line}</td>
                    <td className="p-2.5">{d.product?.name ?? ""}</td>
                    <td className="p-2.5">{d.product?.sku ?? ""}</td>
                    <td className={cn("p-2.5", TONE[d.status])}>{LABEL[d.status]}{d.messages.length > 0 && `: ${d.messages.join("; ")}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {drafts.length > 200 && <p className="mt-1 text-sm text-muted">Showing the first 200 rows. All rows are imported.</p>}
          <Button className="mt-4" onClick={() => void run()} disabled={busy || importable === 0}>{busy ? "Importing…" : `Import ${importable} products`}</Button>
        </section>
      )}

      {result && (
        <section className="mt-6 rounded-lg border border-border bg-surface p-4" aria-live="polite">
          <p className="font-semibold">Saved on this device: {result.imported} products imported{result.failed.length > 0 && `, ${result.failed.length} rows not imported`}.</p>
          {result.failed.length > 0 && <Button variant="secondary" className="mt-3" onClick={() => downloadFailed(result.failed)}>Download the rows not imported</Button>}
        </section>
      )}

      {!wizard && <section className="mt-10 border-t border-border pt-6">
        <h2 className="text-xl font-extrabold">Start over</h2>
        <p className="mt-1 text-sm text-muted">Removes all {productCount ?? 0} products from this device, together with their stock and stock history. Bills already made are kept. This cannot be undone.</p>
        {confirmRemove ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => void removeAllProducts().then(() => { setConfirmRemove(false); setResult(undefined); })}>Yes, remove all products</Button>
            <Button variant="secondary" onClick={() => setConfirmRemove(false)}>Cancel</Button>
          </div>
        ) : (
          <Button variant="secondary" className="mt-3" disabled={!productCount} onClick={() => setConfirmRemove(true)}>Remove all products</Button>
        )}
      </section>}
    </div>
  );
}
