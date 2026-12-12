import { expect, it } from "vitest";
import type { Product, StockMovement } from "@/types/inventory";
import { buildDashboard, netSold } from "./dashboard";

const now = new Date(2026, 5, 15, 12).getTime();
const p = (id: string, cost: number, sell: number, reorder: number, category = "A", active = true): Product =>
  ({ id, name: id, sku: id, category, purchasePrice: cost, sellingPrice: sell, reorderLevel: reorder, active, updatedAt: 0 });
const mv = (type: StockMovement["type"], qty: number, daysAgo: number): StockMovement =>
  ({ transactionId: `${type}${daysAgo}${qty}`, productId: "a", warehouseId: "w1", type, quantityDelta: qty, userId: "u", clientCreatedAt: now - daysAgo * 86_400_000, sync: "synced" });

it("values stock at cost and retail across warehouses, skipping inactive products", () => {
  const d = buildDashboard(
    [p("a", 10, 25, 5), p("b", 4, 9, 1, "B"), p("gone", 99, 99, 0, "A", false)],
    [{ productId: "a", warehouseId: "w1", quantity: 3 }, { productId: "a", warehouseId: "w2", quantity: 2 }, { productId: "b", warehouseId: "w1", quantity: 0 }, { productId: "gone", warehouseId: "w1", quantity: 50 }],
    [{ id: "w1", name: "W1", code: "W1", active: true }, { id: "w2", name: "W2", code: "W2", active: true }],
    [], now,
  );
  expect(d).toMatchObject({ products: 2, units: 5, cost: 50, retail: 125, out: 1 });
  expect(d.low.map((r) => r.product.id)).toEqual(["b", "a"]); // b is empty, a is at 5 ≤ 5
  expect(d.byWarehouse.map((w) => w.cost)).toEqual([30, 20]);
  expect(d.byCategory).toEqual([{ name: "A", value: 50 }]); // B has no value so it is left out
});

it("buckets stock in/out by day and ignores transfers and old movements", () => {
  const d = buildDashboard([p("a", 1, 2, 0)], [], [], [mv("stock_in", 5, 0), mv("stock_out", -2, 0), mv("stock_out", -1, 3), mv("transfer_dispatch", -9, 0), mv("stock_in", 7, 30)], now);
  expect(d.daily).toHaveLength(14);
  expect(d.daily.at(-1)).toMatchObject({ in: 5, out: 2 });
  expect(d.daily.at(-4)).toMatchObject({ in: 0, out: 1 });
  expect(d.daily.reduce((n, x) => n + x.in, 0)).toBe(5);
});

it("customer returns come off stock out, per day and per product", () => {
  const ms = [mv("stock_out", -20, 0), mv("return", 10, 0)];
  expect(buildDashboard([p("a", 1, 2, 0)], [], [], ms, now).daily.at(-1)).toMatchObject({ in: 0, out: 10 });
  expect(netSold(ms).get("a")).toBe(10);
  expect(netSold([mv("return", 5, 0)]).get("a")).toBeUndefined(); // a return of an older sale never makes the pace negative
});
