import { isApproved, type Bill, type Product, type SalesReturn, type StockBalance, type Warehouse } from "@/types/inventory";

const DAY = 86_400_000;
const startOfDay = (ts: number) => new Date(ts).setHours(0, 0, 0, 0);

export interface StockRow {
  product: Product;
  byWarehouse: Record<string, number>;
  total: number;
  cost: number;
  retail: number;
}

/** One row per active product with its stock in every warehouse, the combined total and its value. */
export function stockReport(products: Product[], stock: StockBalance[]): StockRow[] {
  return products
    .filter((p) => p.active)
    .map((product) => {
      const byWarehouse: Record<string, number> = {};
      for (const s of stock) if (s.productId === product.id) byWarehouse[s.warehouseId] = (byWarehouse[s.warehouseId] ?? 0) + s.quantity;
      const total = Object.values(byWarehouse).reduce((n, q) => n + q, 0);
      return { product, byWarehouse, total, cost: total * product.purchasePrice, retail: total * product.sellingPrice };
    })
    .sort((a, b) => a.product.name.localeCompare(b.product.name));
}

/** Products at or under their low-stock level, emptiest first. `warehouseId` limits it to one warehouse, otherwise combined stock counts. */
export function lowStock(rows: StockRow[], warehouseId?: string) {
  return rows
    .map((r) => ({ row: r, qty: warehouseId ? (r.byWarehouse[warehouseId] ?? 0) : r.total, level: r.product.reorderLevel }))
    .filter((x) => x.qty <= x.level)
    .sort((a, b) => a.qty - b.qty || a.row.product.name.localeCompare(b.row.product.name));
}

/** Stock value at each product's current purchase cost (a single, simple costing rule), grouped by warehouse and category. */
export function valuation(rows: StockRow[], warehouses: Warehouse[]) {
  const byWarehouse = warehouses.map((warehouse) => ({
    warehouse,
    units: rows.reduce((n, r) => n + (r.byWarehouse[warehouse.id] ?? 0), 0),
    cost: rows.reduce((n, r) => n + (r.byWarehouse[warehouse.id] ?? 0) * r.product.purchasePrice, 0),
    retail: rows.reduce((n, r) => n + (r.byWarehouse[warehouse.id] ?? 0) * r.product.sellingPrice, 0),
  }));
  const cats = new Map<string, { units: number; cost: number; retail: number }>();
  for (const r of rows) {
    const c = cats.get(r.product.category) ?? { units: 0, cost: 0, retail: 0 };
    cats.set(r.product.category, { units: c.units + r.total, cost: c.cost + r.cost, retail: c.retail + r.retail });
  }
  return {
    cost: rows.reduce((n, r) => n + r.cost, 0),
    retail: rows.reduce((n, r) => n + r.retail, 0),
    byWarehouse,
    byCategory: [...cats].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.cost - a.cost),
  };
}

export interface Totals { bills: number; units: number; total: number }

/** Sales and purchases over the last `days` days (today included), optionally for one warehouse. */
export function salesAndPurchases(bills: Bill[], opts: { days: number; warehouseId?: string; now?: number; returns?: SalesReturn[] }) {
  const now = opts.now ?? Date.now();
  const first = startOfDay(now) - (opts.days - 1) * DAY;
  const daily = Array.from({ length: opts.days }, (_, i) => ({ day: first + i * DAY, sales: 0, purchases: 0, salesUnits: 0, purchaseUnits: 0 }));
  const sales: Totals = { bills: 0, units: 0, total: 0 };
  const purchases: Totals = { bills: 0, units: 0, total: 0 };
  const top = new Map<string, { id: string; name: string; sku: string; units: number; revenue: number }>();

  for (const b of bills) {
    if (b.clientCreatedAt < first || (opts.warehouseId && b.warehouseId !== opts.warehouseId)) continue;
    const day = daily[Math.floor((startOfDay(b.clientCreatedAt) - first) / DAY)];
    if (!day) continue;
    const units = b.lines.reduce((n, l) => n + l.quantity, 0);
    const t = b.kind === "sale" ? sales : purchases;
    t.bills += 1; t.units += units; t.total += b.total;
    if (b.kind === "sale") {
      day.sales += b.total; day.salesUnits += units;
      for (const l of b.lines) {
        const x = top.get(l.productId) ?? { id: l.productId, name: l.name, sku: l.sku, units: 0, revenue: 0 };
        top.set(l.productId, { ...x, units: x.units + l.quantity, revenue: x.revenue + l.quantity * l.unitPrice });
      }
    } else {
      day.purchases += b.total; day.purchaseUnits += units;
    }
  }
  // Refunds come off sales, whether or not the pieces went back on the shelf.
  let refunded = 0;
  for (const r of opts.returns ?? []) {
    if (!isApproved(r) || r.clientCreatedAt < first || (opts.warehouseId && r.warehouseId !== opts.warehouseId)) continue;
    const day = daily[Math.floor((startOfDay(r.clientCreatedAt) - first) / DAY)];
    if (!day) continue;
    const units = r.lines.reduce((n, l) => n + l.quantity, 0);
    refunded += r.total; sales.total -= r.total; sales.units -= units; day.sales -= r.total; day.salesUnits -= units;
    for (const l of r.lines) {
      const x = top.get(l.productId);
      if (x) top.set(l.productId, { ...x, units: x.units - l.quantity, revenue: x.revenue - l.quantity * l.unitPrice });
    }
  }
  return { sales, purchases, daily, refunded, top: [...top.values()].sort((a, b) => b.revenue - a.revenue) };
}

/** CSV that opens cleanly in Excel: quoted cells, and a BOM so accents survive. */
/** Text that starts with = + - @ (or a tab/CR) would run as a formula when the file is opened in Excel, so it gets a leading apostrophe. Numbers are left alone. */
const safe = (c: string | number) => (typeof c === "string" && /^[=+\-@\t\r]/.test(c) ? `'${c}` : String(c));
export const toCsv = (rows: (string | number)[][]) =>
  "﻿" + rows.map((r) => r.map((c) => `"${safe(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
