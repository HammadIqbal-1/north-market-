import Dexie, { type EntityTable, type Table } from "dexie";
import type { AppUser, Bill, OutboxItem, Product, SalesReturn, StockBalance, StockMovement, Transfer, Warehouse } from "@/types/inventory";

class LocalDB extends Dexie {
  products!: EntityTable<Product, "id">;
  warehouses!: EntityTable<Warehouse, "id">;
  stock!: Table<StockBalance, [string, string]>;
  movements!: EntityTable<StockMovement, "transactionId">;
  outbox!: EntityTable<OutboxItem, "transactionId">;
  bills!: EntityTable<Bill, "id">;
  returns!: EntityTable<SalesReturn, "id">;
  transfers!: EntityTable<Transfer, "id">;
  users!: EntityTable<AppUser, "id">;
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
    // v2: standalone clientCreatedAt index for "recent activity" queries.
    this.version(2).stores({
      movements: "transactionId, clientCreatedAt, [warehouseId+clientCreatedAt], productId, sync",
    });
    // v3: sales and purchase bills.
    this.version(3).stores({ bills: "id, billNo, [kind+clientCreatedAt], warehouseId, sync" });
    // v4: warehouse transfers.
    this.version(4).stores({ transfers: "id, number, status, sourceId, destinationId, createdAt" });
    // v5: user accounts.
    this.version(5).stores({ users: "id, &username, role, active" });
    // v6: customer returns against sales bills.
    this.version(6).stores({ returns: "id, returnNo, billId, warehouseId, sync" });
  }
}

export const db = new LocalDB();
