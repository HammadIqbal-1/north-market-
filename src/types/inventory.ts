export type Role = "owner" | "warehouse";
export type SyncState = "pending" | "syncing" | "synced" | "failed";

export type MovementType =
  | "opening"
  | "stock_in"
  | "stock_out"
  | "adjustment"
  | "transfer_dispatch"
  | "transfer_receipt";

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  reorderLevel: number;
  active: boolean;
  updatedAt: number;
}

export interface Warehouse {
  id: string;
  name: string;
  code: string;
  active: boolean;
}

/** Current-balance projection. The movement ledger stays authoritative. */
export interface StockBalance {
  productId: string;
  warehouseId: string;
  quantity: number;
}

export interface StockMovement {
  /** Client UUID — doubles as the server idempotency key. */
  transactionId: string;
  productId: string;
  warehouseId: string;
  type: MovementType;
  quantityDelta: number;
  reason?: string;
  reference?: string;
  userId: string;
  clientCreatedAt: number;
  sync: SyncState;
}

export type BillKind = "sale" | "purchase";

export interface BillLine {
  productId: string;
  /** Snapshot so a reprinted bill never changes when the catalogue does. */
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
}

export interface Bill {
  /** Client UUID — idempotency key for the whole bill. */
  id: string;
  kind: BillKind;
  billNo: string;
  warehouseId: string;
  lines: BillLine[];
  total: number;
  createdBy: string;
  clientCreatedAt: number;
  sync: SyncState;
}

/** Durable outbox: written in the same IndexedDB transaction as the change it describes. */
export type OutboxItem = {
  transactionId: string;
  state: SyncState;
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
  createdAt: number;
} & ({ kind: "movement"; payload: StockMovement } | { kind: "product"; payload: Product } | { kind: "bill"; payload: Bill });
