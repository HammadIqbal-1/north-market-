import { db } from "@/db/local-db";
import { applyMovement } from "./movements";
import { generateInternalEan } from "@/lib/ean13";
import type { Product } from "@/types/inventory";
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

/** Creates or updates a product and queues it for sync in one IndexedDB transaction. */
/** `image`: undefined keeps the current photo, null removes it, a Blob replaces it. */
export async function saveProduct(input: ProductInput, id?: string, image?: Blob | null): Promise<Product> {
  return db.transaction("rw", db.products, db.outbox, async () => {
    const clash = await db.products.where("sku").equals(input.sku).first();
    if (clash && clash.id !== id) throw new DuplicateSkuError();
    // One barcode, one product — otherwise a scan is ambiguous.
    const bc = input.barcode ? await db.products.where("barcode").equals(input.barcode).first() : undefined;
    if (bc && bc.id !== id) throw new DuplicateBarcodeError();
    const now = Date.now();
    const photo = image === undefined ? (id ? (await db.products.get(id))?.image : undefined) : (image ?? undefined);
    const product: Product = { ...input, id: id ?? crypto.randomUUID(), image: photo, updatedAt: now };
    await db.products.put(product);
    await db.outbox.add({
      transactionId: crypto.randomUUID(),
      kind: "product",
      payload: product,
      state: "pending",
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
    });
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
