import { db } from "@/db/local-db";
import { applyMovement } from "./movements";
import { saveProduct } from "./products";
import type { DraftRow } from "@/features/import/rows";

export interface ImportResult { imported: number; failed: { line: number; reason: string }[] }

/** One transaction per row, so a bad row (for example a barcode already in use) never blocks the rest. Opening stock goes through the normal write path. */
export async function importProducts(drafts: DraftRow[], userId: string): Promise<ImportResult> {
  const result: ImportResult = { imported: 0, failed: drafts.filter((d) => d.status === "error").map((d) => ({ line: d.line, reason: d.messages.join("; ") })) };
  for (const d of drafts) {
    if (!d.product || (d.status !== "ready" && d.status !== "note")) continue;
    const product = d.product;
    try {
      await db.transaction("rw", db.products, db.movements, db.stock, db.outbox, async () => {
        const saved = await saveProduct(product);
        for (const [warehouseId, quantity] of Object.entries(d.quantities))
          await applyMovement({ productId: saved.id, warehouseId, type: "opening", quantityDelta: quantity, reason: "Imported from file", userId });
      });
      result.imported++;
    } catch (e) {
      result.failed.push({ line: d.line, reason: e instanceof Error ? e.message : "Could not save this row" });
    }
  }
  result.failed.sort((a, b) => a.line - b.line);
  return result;
}

/** Wipes every product with its stock and stock history on this device. Bills keep their own copy of what was sold. */
export const removeAllProducts = () =>
  db.transaction("rw", db.products, db.stock, db.movements, db.outbox, async () => {
    await Promise.all([db.products.clear(), db.stock.clear(), db.movements.clear()]);
    await db.outbox.filter((o) => o.kind === "product" || o.kind === "movement").delete();
  });
