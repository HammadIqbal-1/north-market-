import { beforeEach, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { toCommand } from "@/features/sync/engine";
import { recordBill } from "./bills";
import { InsufficientStockError } from "./movements";

const wh = { id: "w1", code: "WH1" };
const product = (id: string, sellingPrice: number) => ({ id, name: `P ${id}`, sku: id, category: "c", purchasePrice: 1, sellingPrice, reorderLevel: 0, active: true, updatedAt: 0 });

beforeEach(async () => {
  await Promise.all([db.bills, db.movements, db.stock, db.outbox, db.meta, db.products].map((t) => t.clear()));
  await db.products.bulkAdd([product("a", 10), product("b", 2.5)]);
  await db.stock.bulkPut([{ productId: "a", warehouseId: "w1", quantity: 5 }, { productId: "b", warehouseId: "w1", quantity: 1 }]);
});

it("sale: one bill, one outbox entry, stock out per line, temporary label", async () => {
  const bill = await recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 2 }, { productId: "b", quantity: 1 }] });
  expect(bill).toMatchObject({ total: 22.5 });
  expect(bill.billNo).toMatch(/^S-NEW-[0-9A-F]{6}$/); // the server gives the official number on sync
  expect((await db.stock.get(["a", "w1"]))?.quantity).toBe(3);
  expect(await db.movements.count()).toBe(2);
  expect(await db.outbox.count()).toBe(1); // the bill is the synced unit
  expect((await recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 1 }] })).billNo).not.toBe(bill.billNo);
});

it("sale: one short line aborts the whole bill", async () => {
  await expect(recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 1 }, { productId: "b", quantity: 2 }] })).rejects.toBeInstanceOf(InsufficientStockError);
  expect((await db.stock.get(["a", "w1"]))?.quantity).toBe(5);
  expect(await db.bills.count() + (await db.movements.count()) + (await db.outbox.count())).toBe(0);
});

it("purchase: stock in", async () => {
  await recordBill({ kind: "purchase", warehouse: wh, userId: "u", lines: [{ productId: "b", quantity: 10 }] });
  expect((await db.stock.get(["b", "w1"]))?.quantity).toBe(11);
});

it("keeps a sale's customer name, trimmed, and sends it; blank or purchase bills have none", async () => {
  await db.products.put({ id: "cn", name: "Cn", sku: "CN", category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 0, active: true, updatedAt: 0 });
  await db.stock.put({ productId: "cn", warehouseId: "w1", quantity: 9 });
  const sell = (kind: "sale" | "purchase", customerName?: string) => recordBill({ kind, warehouse: { id: "w1", code: "WH1" }, userId: "u", customerName, lines: [{ productId: "cn", quantity: 1 }] });
  const sale = await sell("sale", "  Sara Khan  ");
  expect(sale.customerName).toBe("Sara Khan");
  expect((toCommand((await db.outbox.get(sale.id))!)!.payload as { customerName?: string }).customerName).toBe("Sara Khan");
  expect((await sell("sale", "   ")).customerName).toBeUndefined();
  expect((await sell("purchase", "Sara")).customerName).toBeUndefined();
});
