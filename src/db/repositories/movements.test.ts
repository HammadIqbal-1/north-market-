import { beforeEach, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { InsufficientStockError, recordMovement } from "./movements";

const base = { productId: "p1", warehouseId: "w1", userId: "u1" } as const;

beforeEach(async () => {
  await Promise.all([db.movements.clear(), db.stock.clear(), db.outbox.clear()]);
  await db.stock.put({ productId: "p1", warehouseId: "w1", quantity: 5 });
});

it("writes movement, balance and outbox together", async () => {
  const m = await recordMovement({ ...base, type: "stock_out", quantityDelta: -2 });
  expect((await db.stock.get(["p1", "w1"]))?.quantity).toBe(3);
  expect(await db.movements.get(m.transactionId)).toMatchObject({ sync: "pending", quantityDelta: -2 });
  expect(await db.outbox.get(m.transactionId)).toMatchObject({ state: "pending", kind: "movement" });
});

it("rejects stock-out below zero and writes nothing", async () => {
  await expect(recordMovement({ ...base, type: "stock_out", quantityDelta: -6 })).rejects.toBeInstanceOf(InsufficientStockError);
  expect((await db.stock.get(["p1", "w1"]))?.quantity).toBe(5);
  expect(await db.movements.count()).toBe(0);
  expect(await db.outbox.count()).toBe(0);
});
