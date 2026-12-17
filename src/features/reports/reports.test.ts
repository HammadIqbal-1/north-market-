import { expect, it } from "vitest";
import type { Bill, Product, SalesReturn, StockBalance, Warehouse } from "@/types/inventory";
import { lowStock, salesAndPurchases, stockReport, toCsv, valuation } from "./reports";

const p = (id: string, category: string, cost: number, price: number, reorderLevel: number, active = true): Product =>
  ({ id, name: `P ${id}`, sku: id, category, purchasePrice: cost, sellingPrice: price, reorderLevel, active, updatedAt: 0 });
const products = [p("a", "Lights", 10, 20, 5), p("b", "Locks", 40, 60, 2), p("c", "Locks", 1, 2, 0, false)];
const stock: StockBalance[] = [
  { productId: "a", warehouseId: "w1", quantity: 3 }, { productId: "a", warehouseId: "w2", quantity: 4 },
  { productId: "b", warehouseId: "w1", quantity: 2 }, { productId: "c", warehouseId: "w1", quantity: 99 },
];
const warehouses: Warehouse[] = [{ id: "w1", name: "One", code: "W1", active: true }, { id: "w2", name: "Two", code: "W2", active: true }];

it("stock report: active products only, per warehouse and combined, valued at cost and retail", () => {
  const rows = stockReport(products, stock);
  expect(rows.map((r) => r.product.id)).toEqual(["a", "b"]);
  expect(rows[0]).toMatchObject({ total: 7, cost: 70, retail: 140, byWarehouse: { w1: 3, w2: 4 } });
});

it("low stock: combined by default, per warehouse when asked", () => {
  const rows = stockReport(products, stock);
  expect(lowStock(rows).map((x) => x.row.product.id)).toEqual(["b"]); // a: 7 > 5, b: 2 <= 2
  expect(lowStock(rows, "w1").map((x) => x.row.product.id)).toEqual(["b", "a"]); // emptiest first: b 2... a 3
  expect(lowStock(rows, "w2").map((x) => x.qty)).toEqual([0, 4]); // b has none in w2
});

it("valuation: totals, per warehouse and per category", () => {
  const v = valuation(stockReport(products, stock), warehouses);
  expect(v.cost).toBe(70 + 80);
  expect(v.byWarehouse.map((w) => w.cost)).toEqual([3 * 10 + 2 * 40, 4 * 10]);
  expect(v.byCategory[0]).toMatchObject({ name: "Locks", cost: 80 });
});

const now = new Date(2026, 11, 10, 15).getTime();
const bill = (kind: Bill["kind"], daysAgo: number, warehouseId: string, qty: number, unitPrice: number): Bill => ({
  id: `${kind}${daysAgo}${warehouseId}`, kind, billNo: "x", warehouseId, total: qty * unitPrice, createdBy: "u", sync: "pending",
  clientCreatedAt: now - daysAgo * 86_400_000, lines: [{ productId: "a", name: "P a", sku: "a", quantity: qty, unitPrice }],
});

it("sales and purchases: totals, window, warehouse filter, top products", () => {
  const bills = [bill("sale", 0, "w1", 2, 10), bill("sale", 3, "w2", 1, 10), bill("purchase", 1, "w1", 5, 4), bill("sale", 40, "w1", 9, 10)];
  const all = salesAndPurchases(bills, { days: 7, now });
  expect(all.sales).toEqual({ bills: 2, units: 3, total: 30 });
  expect(all.purchases).toEqual({ bills: 1, units: 5, total: 20 });
  expect(all.daily).toHaveLength(7);
  expect(all.daily[6].sales).toBe(20);
  expect(all.top[0]).toMatchObject({ units: 3, revenue: 30 });
  expect(salesAndPurchases(bills, { days: 7, warehouseId: "w1", now }).sales.total).toBe(20);
  expect(salesAndPurchases(bills, { days: 90, now }).sales.bills).toBe(3);
});

it("sales are shown net of refunds, within the window and warehouse", () => {
  const bills = [bill("sale", 0, "w1", 2, 10)];
  const ret = (daysAgo: number, warehouseId: string, quantity: number): SalesReturn => ({
    id: `r${daysAgo}${warehouseId}`, returnNo: "R", billId: "x", billNo: "S", warehouseId, reason: "other", restock: true, createdBy: "u", sync: "pending", total: quantity * 10,
    clientCreatedAt: now - daysAgo * 86_400_000, lines: [{ productId: "p", name: "P", sku: "p", quantity, unitPrice: 10 }],
  });
  const returns = [ret(0, "w1", 1), ret(0, "w2", 1), ret(40, "w1", 1)];
  const net = salesAndPurchases(bills, { days: 7, now, returns });
  expect(net.sales).toEqual({ bills: 1, units: 0, total: 0 }); // 2 sold, 2 returned in the window (the 40-day-old return is outside it)
  expect(net.refunded).toBe(20);
  const w1 = salesAndPurchases(bills, { days: 7, warehouseId: "w1", now, returns });
  expect(w1).toMatchObject({ refunded: 10, sales: { total: 10, units: 1 } });
  expect(w1.daily[6].sales).toBe(10);
});

it("csv: quotes cells and escapes quotes", () => {
  expect(toCsv([["a", 'say "hi"'], [1, 2]])).toBe('﻿"a","say ""hi"""\r\n"1","2"');
});

it("toCsv neutralises spreadsheet formulas in text but keeps numbers", () => {
  const out = toCsv([['=HYPERLINK("http://evil")', "+1", "@SUM(A1)", "plain", -5]]);
  expect(out).toContain(`"'=HYPERLINK(""http://evil"")"`);
  expect(out).toContain(`"'+1"`);
  expect(out).toContain(`"'@SUM(A1)"`);
  expect(out).toContain(`"plain","-5"`);
});
