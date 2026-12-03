import Dexie, { type EntityTable } from "dexie";
import type { OutboxItem, Product, StockBalance, StockMovement, Warehouse } from "@/types/inventory";

class LocalDB extends Dexie {
  products!: EntityTable<Product, "id">;
  warehouses!: EntityTable<Warehouse, "id">;
  stock!: EntityTable<StockBalance>;
  movements!: EntityTable<StockMovement, "transactionId">;
  outbox!: EntityTable<OutboxItem, "transactionId">;
  meta!: EntityTable<{ key: string; value: unknown }, "key">;

  constructor() {
    super("north-inventory");
    // Only indexed fields are listed; bump the version (never edit) to change schema.
    this.version(1).stores({
      products: "id, &sku, barcode, name, category, active",
      warehouses: "id, code",
      stock: "[productId+warehouseId], warehouseId",
      movements: "transactionId, [warehouseId+clientCreatedAt], productId, sync",
      outbox: "transactionId, state, nextAttemptAt",
      meta: "key",
    });
  }
}

export const db = new LocalDB();
