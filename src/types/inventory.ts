export type Role = "owner" | "warehouse";
export type SyncState = "pending" | "syncing" | "synced" | "failed";

export type MovementType =
  | "opening"
  | "stock_in"
  | "stock_out"
  | "return"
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
  /** Small JPEG (≤480 px) kept on the device. ponytail: uploaded to the server once the backend exists. */
  image?: Blob;
  updatedAt: number;
}

export interface AppUser {
  id: string;
  name: string;
  /** Lowercase, unique. Accounts created through server sign-up use their email here. */
  username: string;
  email?: string;
  role: Role;
  /** Warehouses a warehouse user may operate on. Owners see everything, so theirs is empty. */
  warehouseIds: string[];
  /** Disabled accounts keep their history; they are never deleted. */
  active: boolean;
  createdAt: number;
  /** Set when an admin invited this person: what they do, who invited them, and when they joined. */
  jobTitle?: string;
  invitedByName?: string;
  joinedAt?: number;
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
  /** The temporary label printed while offline, kept after the server gives the official number. */
  clientNo?: string;
  warehouseId: string;
  /** Sales only, and optional: a walk-in customer need not give one. */
  customerName?: string;
  lines: BillLine[];
  total: number;
  createdBy: string;
  clientCreatedAt: number;
  sync: SyncState;
}

export type ReturnReason = "changed_mind" | "faulty" | "wrong_item" | "other";

/** A salesman's return waits for an admin. */
export type ReturnStatus = "requested" | "approved" | "rejected";
/** Only approved returns count in money and stock totals. Returns from before approval existed have no status. */
export const isApproved = (r: { status?: ReturnStatus }) => (r.status ?? "approved") === "approved";

/** A customer bringing sold items back. `restock: false` records the refund but leaves stock alone (faulty goods). */
export interface SalesReturn {
  /** Client UUID — idempotency key for the whole return. */
  id: string;
  returnNo: string;
  billId: string;
  billNo: string;
  warehouseId: string;
  lines: BillLine[];
  total: number;
  reason: ReturnReason;
  restock: boolean;
  status?: ReturnStatus;
  decidedBy?: string;
  /** Kept with the decision: a salesman's device doesn't hold other people's accounts. */
  decidedByName?: string;
  decidedAt?: number;
  /** What the admin wrote when approving or rejecting; the salesman reads it. */
  decisionNote?: string;
  createdBy: string;
  clientCreatedAt: number;
  sync: SyncState;
}

export type TransferStatus = "draft" | "dispatched" | "received" | "cancelled";

export interface TransferLine {
  productId: string;
  name: string;
  sku: string;
  quantity: number;
}

export interface Transfer {
  id: string;
  number: string;
  sourceId: string;
  destinationId: string;
  lines: TransferLine[];
  status: TransferStatus;
  createdBy: string;
  createdAt: number;
  dispatchedBy?: string;
  dispatchedAt?: number;
  receivedBy?: string;
  receivedAt?: number;
  cancelledAt?: number;
  /** State of the latest queued command, not of the transfer's business status. */
  sync: SyncState;
}

/** Each transfer step is its own idempotent command, so dispatch/receive can never apply twice. */
export interface TransferCommand {
  action: "create" | "dispatch" | "receive" | "cancel";
  transfer: Transfer;
  at: number;
}

/** The product fields the server holds. */
export type ProductField = "name" | "sku" | "barcode" | "category" | "purchasePrice" | "sellingPrice" | "reorderLevel" | "active";

/** Durable outbox: written in the same IndexedDB transaction as the change it describes. */
export type OutboxItem = {
  transactionId: string;
  state: SyncState;
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
  createdAt: number;
} & ({ kind: "movement"; payload: StockMovement } | { kind: "product"; payload: Product; /** An edit: only these go to the server. Absent for a new product. */ changed?: ProductField[] } | { kind: "warehouse"; payload: Warehouse } | { kind: "user"; payload: AppUser } | { kind: "bill"; payload: Bill } | { kind: "return"; payload: SalesReturn } | { kind: "transfer"; payload: TransferCommand });
