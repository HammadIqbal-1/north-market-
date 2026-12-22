import { beforeEach, expect, it, vi } from "vitest";
import { db } from "@/db/local-db";
import { toCommand } from "@/features/sync/engine";
import { commandSchema } from "@/lib/validation/sync";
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

it("an edit queues only the fields that changed, and a save that changes nothing queues nothing", async () => {
  const { id } = await saveProduct(input);
  await db.outbox.clear();

  await saveProduct(input, id, new Blob(["a"])); // only the photo, which never leaves the device
  expect(await db.outbox.count()).toBe(0);

  await saveProduct({ ...input, name: "Plug 2" }, id);
  const [item] = await db.outbox.toArray();
  expect(toCommand(item)?.payload).toEqual({ id, changes: { name: "Plug 2" } });
  expect(() => commandSchema.parse(toCommand(item))).not.toThrow();
});

it("a form left open while a sync changed the price or cost sends only what the person edited", async () => {
  const { id } = await saveProduct({ ...input, purchasePrice: 0, sellingPrice: 10 });
  const opened = (await db.products.get(id))!; // what the form shows
  await db.outbox.clear();
  await db.products.update(id, { purchasePrice: 5, sellingPrice: 15 }); // a pull lands while the form is open

  await saveProduct({ ...input, purchasePrice: 0, sellingPrice: 10, name: "Renamed" }, id, undefined, opened);

  expect(toCommand((await db.outbox.toArray())[0])?.payload).toEqual({ id, changes: { name: "Renamed" } });
  expect(await db.products.get(id)).toMatchObject({ name: "Renamed", purchasePrice: 5, sellingPrice: 15 });
});

it("queued edits of one product keep their order even when the clock does not move", async () => {
  const { id } = await saveProduct(input);
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  await saveProduct({ ...input, name: "Plug 2" }, id);
  await saveProduct({ ...input, name: "Plug 3" }, id);
  clock.mockRestore();
  const times = (await db.outbox.toArray()).sort((a, b) => a.createdAt - b.createdAt);
  expect(new Set(times.map((i) => i.createdAt)).size).toBe(3);
  expect(times.map((i) => i.kind === "product" && i.payload.name)).toEqual(["Plug", "Plug 2", "Plug 3"]);
});
