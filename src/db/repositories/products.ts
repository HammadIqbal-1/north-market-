import { db } from "@/db/local-db";
import { applyMovement } from "./movements";
import { generateInternalEan } from "@/lib/ean13";
import type { OutboxItem, Product, ProductField } from "@/types/inventory";
import type { ProductInput } from "@/lib/validation/product";

export class DuplicateBarcodeError extends Error {
  constructor() {
    super("That barcode is already used by another product.");
  }
}

export class DuplicateSkuError extends Error {
  constructor() {
    super("That SKU is already used by another product.");
  }
}

/** The product fields the server holds. */
export const SYNCED: ProductField[] = ["name", "sku", "barcode", "category", "purchasePrice", "sellingPrice", "reorderLevel", "active"];

/**
 * Creates or updates a product and queues it for sync in one IndexedDB transaction.
 * `image`: undefined keeps the current photo, null removes it, a Blob replaces it.
 * `opened`: the product as the edit form first showed it. A sync may have changed the row since, and only what the person
 * actually edited may be written over it.
 */
export async function saveProduct(input: ProductInput, id?: string, image?: Blob | null, opened?: Pick<Product, ProductField>): Promise<Product> {
  return db.transaction("rw", db.products, db.outbox, async () => {
    const current = id ? await db.products.get(id) : undefined;
    const before = opened ?? current;
    const edited = before ? SYNCED.filter((k) => before[k] !== input[k]) : [];
    const now = Date.now();
    const photo = image === undefined ? current?.image : (image ?? undefined);
    const product: Product = current
      ? { ...current, ...(Object.fromEntries(edited.map((k) => [k, input[k]])) as Partial<Product>), image: photo, updatedAt: now }
      : { ...input, id: id ?? crypto.randomUUID(), image: photo, updatedAt: now };

    const clash = await db.products.where("sku").equals(product.sku).first();
    if (clash && clash.id !== id) throw new DuplicateSkuError();
    // One barcode, one product — otherwise a scan is ambiguous.
    const bc = product.barcode ? await db.products.where("barcode").equals(product.barcode).first() : undefined;
    if (bc && bc.id !== id) throw new DuplicateBarcodeError();
    await db.products.put(product);

    // A new product goes to the server whole. An edit sends only what changed, so it can't undo a newer change made elsewhere.
    let changed: ProductField[] | undefined;
    let createdAt = now;
    if (current) {
      const queued = (await db.outbox.toArray()).flatMap((i) => (i.kind === "product" && i.payload.id === id ? [i] : []));
      // Strictly after what is queued, even if the clock repeats or moves back: the order of edits decides which value wins.
      createdAt = Math.max(now, ...queued.map((i) => i.createdAt + 1));
      // Edits the server refused are replaced by this one, which carries their fields too.
      const refused = queued.filter((i) => i.state === "failed");
      // While a whole product is still queued or refused, the server may not have it yet, so this one goes whole as well.
      if (queued.every((i) => i.changed)) {
        changed = [...new Set([...edited, ...refused.flatMap((i) => i.changed!)])];
        if (changed.length === 0) return product;
      }
      await db.outbox.bulkDelete(refused.map((i) => i.transactionId));
    }
    const item: OutboxItem = {
      changed,
      transactionId: crypto.randomUUID(),
      kind: "product",
      payload: product,
      state: "pending",
      attempts: 0,
      nextAttemptAt: now,
      createdAt,
    };
    await db.outbox.add(item);
    return product;
  });
}

/** A new product and its opening stock in one transaction, so the stock always has a ledger entry and a sync item. */
export const createProductWithStock = (input: ProductInput, userId: string, stock?: { warehouseId: string; quantity: number }, image?: Blob | null) =>
  db.transaction("rw", db.products, db.movements, db.stock, db.outbox, async () => {
    const saved = await saveProduct(input, undefined, image);
    if (stock && stock.quantity > 0)
      await applyMovement({ productId: saved.id, warehouseId: stock.warehouseId, type: "opening", quantityDelta: stock.quantity, reason: "Opening stock", userId });
    return saved;
  });

/** Resolve a scanned/typed code: exact barcode first, then SKU. Active products only. */
export async function findByCode(code: string): Promise<Product | undefined> {
  const c = code.trim();
  if (!c) return;
  const hit = (await db.products.where("barcode").equals(c).first()) ?? (await db.products.filter((p) => p.sku.toLowerCase() === c.toLowerCase()).first());
  return hit?.active ? hit : undefined;
}

/** A fresh internal EAN-13 not used by any product yet. */
export async function newUniqueBarcode(): Promise<string> {
  for (;;) {
    const code = generateInternalEan();
    if ((await db.products.where("barcode").equals(code).count()) === 0) return code;
  }
}
