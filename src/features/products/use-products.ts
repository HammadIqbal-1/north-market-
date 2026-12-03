"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/db/local-db";
import type { Product } from "@/types/inventory";

export interface ProductRow extends Product {
  total: number;
  inWarehouse: number;
  /** Stock held in all other warehouses. */
  elsewhere: number;
  /** Stock here valued at purchase cost. */
  valueHere: number;
}

/** Catalogue with stock totals. ponytail: in-memory filter is fine for ~60 products; index search if the catalogue grows 100x. */
export function useProducts(query: string, warehouseId?: string) {
  return useLiveQuery(async (): Promise<ProductRow[]> => {
    const [products, stock] = await Promise.all([db.products.toArray(), db.stock.toArray()]);
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => !q || [p.name, p.sku, p.barcode ?? ""].some((v) => v.toLowerCase().includes(q)))
      .map((p) => {
        const rows = stock.filter((s) => s.productId === p.id);
        const total = rows.reduce((n, s) => n + s.quantity, 0);
        const inWarehouse = rows.find((s) => s.warehouseId === warehouseId)?.quantity ?? 0;
        return { ...p, total, inWarehouse, elsewhere: total - inWarehouse, valueHere: inWarehouse * p.purchasePrice };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [query, warehouseId]);
}
