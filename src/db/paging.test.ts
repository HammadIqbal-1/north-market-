import { beforeAll, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { salesAndPurchases } from "@/features/reports/reports";

const mv = (i: number, warehouseId = "w1", type = "stock_in") => ({ transactionId: `t${i}`, productId: i % 2 ? "pa" : "pb", warehouseId, type, quantityDelta: 1, clientCreatedAt: 1000 + i, sync: "synced" }) as never;

beforeAll(async () => {
  await db.movements.bulkAdd([...Array.from({ length: 25 }, (_, i) => mv(i)), mv(100, "w2")]);
});

it("pages newest first, counts the filter, and ignores other warehouses", async () => {
  const all = db.movements.where("[warehouseId+clientCreatedAt]").between(["w1", 0], ["w1", Infinity]).reverse().filter((m) => m.productId === "pa");
  const [total, p1, p2] = await Promise.all([all.clone().count(), all.clone().offset(0).limit(10).toArray(), all.clone().offset(10).limit(10).toArray()]);
  expect(total).toBe(12);
  expect(p1).toHaveLength(10);
  expect(p2).toHaveLength(2);
  expect(p1[0].clientCreatedAt).toBeGreaterThan(p1[9].clientCreatedAt);
  expect(p1[9].clientCreatedAt).toBeGreaterThan(p2[0].clientCreatedAt);
});

it("the page query as the Movements screen runs it", async () => {
  const all = db.movements.where("[warehouseId+clientCreatedAt]").between(["w1", 0], ["w1", Infinity]).reverse();
  const [total, rows] = await Promise.all([all.clone().count(), all.clone().offset(20).limit(10).toArray()]);
  expect(total).toBe(25);
  expect(rows).toHaveLength(5);
});

it("the previous-period window ends the day before the current one starts", () => {
  const day = 86_400_000, today = new Date().setHours(12, 0, 0, 0);
  const bill = (id: string, ts: number, total: number) => ({ id, kind: "sale", warehouseId: "w1", lines: [{ productId: "p", name: "p", sku: "s", quantity: 1, unitPrice: total }], total, clientCreatedAt: ts }) as never;
  const bills = [bill("a", today, 100), bill("b", today - 3 * day, 40), bill("c", today - 8 * day, 7)];
  const since = new Date(today).setHours(0, 0, 0, 0) - 6 * day; // 7-day window
  const now = salesAndPurchases(bills, { days: 7 });
  const before = salesAndPurchases(bills, { days: 7, now: since - day });
  expect(now.sales.total).toBe(140);
  expect(before.sales.total).toBe(7);
});
