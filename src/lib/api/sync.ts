import type { Command, PushResult } from "@/lib/validation/sync";
import type { Bill, Product, SalesReturn, StockBalance, StockMovement, Transfer, Warehouse, Role } from "@/types/inventory";

/** The server answered with an error status. `message` is safe to show. */
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
/** The request never reached the server (no network, DNS, server down). */
export class OfflineError extends Error {}

type Seq = { seq: number };
type Synced<T> = Omit<T, "sync"> & Seq;
/** What GET /api/sync/pull returns. `purchasePrice` is missing for a salesman: the server never sends cost to them. */
export interface PullResponse {
  cursor: number;
  hasMore: boolean;
  products: (Omit<Product, "image" | "updatedAt" | "purchasePrice"> & { purchasePrice?: number } & Seq)[];
  warehouses: (Warehouse & Seq)[];
  stock: (StockBalance & Seq)[];
  movements: Synced<StockMovement>[];
  bills: Synced<Bill>[];
  returns: Synced<SalesReturn>[];
  transfers: Synced<Transfer>[];
  users: { id: string; name: string; email: string; role: Role; warehouseIds: string[]; active: boolean; seq: number; jobTitle?: string; invitedByName?: string; joinedAt?: number }[];
  /** Everyone this device may know about, so people who no longer exist on the server can be forgotten. */
  userIds?: string[];
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new OfflineError("offline");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status, json.error ?? "Something went wrong. Try again.");
  return json as T;
}

export const pushBatch = (deviceId: string, items: Command[]) =>
  call<{ results: PushResult[] }>("/api/sync/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceId, items }) });

export const pullPage = (cursor: number) => call<PullResponse>(`/api/sync/pull?cursor=${cursor}`);
