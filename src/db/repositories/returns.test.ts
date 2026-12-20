import { beforeEach, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { recordBill } from "./bills";
import { findSalesByNumber, recentReturns, recordReturn, returnedQuantities, returnStatsToday, ReturnTooManyError } from "./returns";

const wh = { id: "w1", code: "WH1" };
const product = (id: string, sellingPrice: number) => ({ id, name: `P ${id}`, sku: id, category: "c", purchasePrice: 1, sellingPrice, reorderLevel: 0, active: true, updatedAt: 0 });
const ret = (bill: Awaited<ReturnType<typeof recordBill>>, quantity: number, over: { restock?: boolean } = {}) =>
  recordReturn({ bill, lines: [{ productId: "a", quantity }], reason: "changed_mind", restock: over.restock ?? true, userId: "u" });

beforeEach(async () => {
  await Promise.all([db.bills, db.returns, db.movements, db.stock, db.outbox, db.meta, db.products].map((t) => t.clear()));
  await db.products.bulkAdd([product("a", 10)]);
  await db.stock.bulkPut([{ productId: "a", warehouseId: "w1", quantity: 10 }]);
});
const sell = () => recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 5 }] }); // stock 10 -> 5

it("finds a sale by a messy scan and refuses purchase bills", async () => {
  const sale = await sell();
  const purchase = await recordBill({ kind: "purchase", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 1 }] });
  expect((await findSalesByNumber(`  ${sale.billNo.toLowerCase()} `)).map((b) => b.id)).toEqual([sale.id]);
  expect(await findSalesByNumber(purchase.billNo)).toEqual([]);
  expect(await findSalesByNumber("")).toEqual([]);
});

it("returns every sale that shares a bill number, so the cashier can choose", async () => {
  const a = await sell();
  await db.bills.add({ ...a, id: "other-device", warehouseId: "w2" });
  expect((await findSalesByNumber(a.billNo)).map((b) => b.id).sort()).toEqual([a.id, "other-device"].sort());
});

it("an offline receipt still finds its sale after the server gives the official number", async () => {
  const a = await sell();
  await db.bills.update(a.id, { billNo: "S-WH1-0042", clientNo: a.billNo }); // what a sync does
  expect((await findSalesByNumber(a.billNo)).map((b) => b.id)).toEqual([a.id]);
  expect((await findSalesByNumber("s-wh1-0042")).map((b) => b.id)).toEqual([a.id]);
});

it("recent returns and today's tiles can be limited to some warehouses", async () => {
  const bill = await sell();
  await ret(bill, 1);
  expect(await recentReturns()).toHaveLength(1);
  expect(await recentReturns(["w1"])).toHaveLength(1);
  expect(await recentReturns(["w2"])).toEqual([]);
  expect(await returnStatsToday(["w1"])).toEqual({ today: 1, refunded: 10, pieces: 1, all: 1 });
  expect(await returnStatsToday(["w2"])).toEqual({ today: 0, refunded: 0, pieces: 0, all: 0 });
});

it("restock return puts pieces back with a ledger entry and one sync item", async () => {
  const bill = await sell();
  const r = await ret(bill, 2);
  expect(r).toMatchObject({ total: 20, restock: true, billNo: bill.billNo });
  expect(r.returnNo).toMatch(/^R-NEW-[0-9A-F]{6}$/);
  expect((await db.stock.get(["a", "w1"]))?.quantity).toBe(7);
  expect(await db.movements.filter((m) => m.reference === r.returnNo).toArray()).toMatchObject([{ type: "return", quantityDelta: 2, sync: "pending" }]);
  expect((await db.outbox.toArray()).filter((o) => o.kind === "return")).toHaveLength(1);
});

it("cannot return more than was sold, across returns, and a failed call writes nothing", async () => {
  const bill = await sell();
  await ret(bill, 3);
  await expect(ret(bill, 3)).rejects.toBeInstanceOf(ReturnTooManyError);
  expect((await db.stock.get(["a", "w1"]))?.quantity).toBe(8);
  expect(await db.returns.count()).toBe(1);
  expect((await returnedQuantities(bill.id)).get("a")).toBe(3);
});

it("faulty return leaves stock alone but uses up the quantity", async () => {
  const bill = await sell();
  await ret(bill, 2, { restock: false });
  expect((await db.stock.get(["a", "w1"]))?.quantity).toBe(5);
  expect(await db.movements.filter((m) => m.type === "return").count()).toBe(0);
  expect((await returnedQuantities(bill.id)).get("a")).toBe(2);
});

it("rejects zero, negative and fractional quantities with no write", async () => {
  const bill = await sell();
  for (const q of [0, -1, 1.5]) await expect(ret(bill, q)).rejects.toBeInstanceOf(RangeError);
  expect(await db.returns.count()).toBe(0);
  expect((await db.stock.get(["a", "w1"]))?.quantity).toBe(5);
});
