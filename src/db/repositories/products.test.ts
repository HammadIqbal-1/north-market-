import { beforeEach, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { saveProduct } from "./products";

const input = { barcode: undefined, name: "Plug", sku: "PLG", category: "Power", purchasePrice: 5, sellingPrice: 9, reorderLevel: 2, active: true };

beforeEach(() => Promise.all([db.products.clear(), db.outbox.clear()]));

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
