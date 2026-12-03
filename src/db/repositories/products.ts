import { db } from "@/db/local-db";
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
export async function saveProduct(input: ProductInput, id?: string): Promise<Product> {
  return db.transaction("rw", db.products, db.outbox, async () => {
    const clash = await db.products.where("sku").equals(input.sku).first();
    if (clash && clash.id !== id) throw new DuplicateSkuError();
    // One barcode, one product — otherwise a scan is ambiguous.
    const bc = input.barcode ? await db.products.where("barcode").equals(input.barcode).first() : undefined;
    if (bc && bc.id !== id) throw new DuplicateBarcodeError();
    const now = Date.now();
    const product: Product = { ...input, id: id ?? crypto.randomUUID(), updatedAt: now };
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
