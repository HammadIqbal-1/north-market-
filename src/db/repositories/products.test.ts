import { beforeEach, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { createProductWithStock, DuplicateSkuError, saveProduct } from "./products";

const input = { barcode: undefined, name: "Plug", sku: "PLG", category: "Power", purchasePrice: 5, sellingPrice: 9, reorderLevel: 2, active: true };

beforeEach(() => Promise.all([db.products.clear(), db.outbox.clear(), db.stock.clear(), db.movements.clear()]));

it("keeps the photo when other details are edited, replaces it, and removes it on request", async () => {
  const photo = new Blob(["a"], { type: "image/jpeg" });
  const { id } = await saveProduct(input, undefined, photo);
  expect((await db.products.get(id))?.image).toBeDefined();

  await saveProduct({ ...input, name: "Plug 2" }, id); // edit without touching the photo
  expect(await db.products.get(id)).toMatchObject({ name: "Plug 2", image: expect.any(Blob) });

  await saveProduct(input, id, new Blob(["bb"], { type: "image/jpeg" }));
  expect((await db.products.get(id))?.image?.size).toBe(2);

  await saveProduct(input, id, null);
  expect((await db.products.get(id))?.image).toBeUndefined();
});

it("creates a product with opening stock, a ledger entry and a sync item, or nothing at all", async () => {
  const { id } = await createProductWithStock(input, "u1", { warehouseId: "w1", quantity: 12 });
  expect(await db.stock.get([id, "w1"])).toMatchObject({ quantity: 12 });
  expect(await db.movements.where("productId").equals(id).toArray()).toMatchObject([{ type: "opening", quantityDelta: 12, sync: "pending" }]);
  expect(await db.outbox.count()).toBe(2); // the product and the movement

  await expect(createProductWithStock(input, "u1", { warehouseId: "w1", quantity: 5 })).rejects.toBeInstanceOf(DuplicateSkuError);
  expect(await db.movements.count()).toBe(1); // the failed create left no stock behind
});
