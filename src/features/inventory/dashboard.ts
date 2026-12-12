import type { Product, StockBalance, StockMovement, Warehouse } from "@/types/inventory";

const DAY = 86_400_000;
const startOfDay = (ts: number) => new Date(ts).setHours(0, 0, 0, 0);

/** Units sold per product over the movements given, net of customer returns. Never negative: a return of an older sale does not slow the pace below zero. */
export function netSold(movements: StockMovement[]) {
  const sold = new Map<string, number>();
  for (const m of movements) if (m.type === "stock_out" || m.type === "return") sold.set(m.productId, (sold.get(m.productId) ?? 0) - m.quantityDelta);
  for (const [id, n] of sold) if (n <= 0) sold.delete(id);
  return sold;
}

/** Everything the dashboard shows, from plain arrays so it is easy to test. Active products only. */
export function buildDashboard(products: Product[], stock: StockBalance[], warehouses: Warehouse[], movements: StockMovement[], now = Date.now(), days = 14) {
  const live = products.filter((p) => p.active);
  const byId = new Map(live.map((p) => [p.id, p]));
  const units = new Map<string, number>();
  const whUnits = new Map<string, number>();
  const whCost = new Map<string, number>();
  for (const s of stock) {
    const p = byId.get(s.productId);
    if (!p) continue;
    units.set(p.id, (units.get(p.id) ?? 0) + s.quantity);
    whUnits.set(s.warehouseId, (whUnits.get(s.warehouseId) ?? 0) + s.quantity);
    whCost.set(s.warehouseId, (whCost.get(s.warehouseId) ?? 0) + s.quantity * p.purchasePrice);
  }
  const rows = live.map((p) => ({ product: p, units: units.get(p.id) ?? 0, cost: (units.get(p.id) ?? 0) * p.purchasePrice }));

  const categories = new Map<string, number>();
  for (const r of rows) categories.set(r.product.category, (categories.get(r.product.category) ?? 0) + r.cost);

  // Only real stock in/out; transfers and adjustments don't say how busy the business is.
  const today = startOfDay(now);
  const daily = Array.from({ length: days }, (_, i) => ({ day: today - (days - 1 - i) * DAY, in: 0, out: 0 }));
  for (const m of movements) {
    const d = daily[Math.floor((startOfDay(m.clientCreatedAt) - daily[0].day) / DAY)];
    if (!d) continue;
    if (m.type === "stock_in") d.in += m.quantityDelta;
    if (m.type === "stock_out") d.out -= m.quantityDelta;
    if (m.type === "return") d.out -= m.quantityDelta; // a customer return takes units back off "out"
  }

  const cost = rows.reduce((n, r) => n + r.cost, 0);
  const retail = rows.reduce((n, r) => n + r.units * r.product.sellingPrice, 0);
  return {
    products: live.length,
    rows,
    units: rows.reduce((n, r) => n + r.units, 0),
    cost,
    retail,
    low: rows.filter((r) => r.units <= r.product.reorderLevel).sort((a, b) => a.units - b.units),
    out: rows.filter((r) => r.units === 0).length,
    byWarehouse: warehouses.map((w) => ({ warehouse: w, units: whUnits.get(w.id) ?? 0, cost: whCost.get(w.id) ?? 0 })),
    byCategory: [...categories].map(([name, value]) => ({ name, value })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value),
    top: [...rows].sort((a, b) => b.cost - a.cost).slice(0, 5),
    daily,
  };
}
