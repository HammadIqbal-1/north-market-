import { db } from "@/db/local-db";
import { HttpError, OfflineError, pullPage, pushBatch, type PullResponse } from "@/lib/api/sync";
import type { Command } from "@/lib/validation/sync";
import type { AppUser, OutboxItem, Product, SyncState } from "@/types/inventory";

export type SyncOutcome = "ok" | "offline" | "signed-out";
const BATCH = 50;
/** Commits can land out of order on the server, so every pull starts a little before the stored cursor. Re-merging a row is harmless. */
const OVERLAP = 50;
const MAX_BACKOFF = 5 * 60_000;
const backoff = (attempts: number) => Math.min(2 ** attempts * 2000, MAX_BACKOFF);

type Movement = Extract<Command, { kind: "movement" }>["payload"];

/** What the server needs, nothing more: no photo, total, user id or sync flag (the server decides those). Null = never sent. */
export function toCommand(item: OutboxItem): Command | null {
  const base = { transactionId: item.transactionId, clientCreatedAt: item.createdAt };
  switch (item.kind) {
    case "movement": {
      const m = item.payload;
      return { kind: "movement", ...base, clientCreatedAt: m.clientCreatedAt, payload: { transactionId: m.transactionId, productId: m.productId, warehouseId: m.warehouseId, type: m.type as Movement["type"], quantityDelta: m.quantityDelta, ...(m.reason ? { reason: m.reason } : {}), ...(m.reference ? { reference: m.reference } : {}) } };
    }
    case "bill": {
      const b = item.payload;
      return { kind: "bill", ...base, clientCreatedAt: b.clientCreatedAt, payload: { id: b.id, kind: b.kind, billNo: b.billNo, warehouseId: b.warehouseId, lines: b.lines.map((l) => ({ productId: l.productId, name: l.name, sku: l.sku, quantity: l.quantity, unitPrice: l.unitPrice })) } };
    }
    case "return": {
      const r = item.payload;
      return { kind: "return", ...base, clientCreatedAt: r.clientCreatedAt, payload: { id: r.id, returnNo: r.returnNo, billId: r.billId, billNo: r.billNo, warehouseId: r.warehouseId, lines: r.lines.map((l) => ({ productId: l.productId, name: l.name, sku: l.sku, quantity: l.quantity, unitPrice: l.unitPrice })), reason: r.reason, restock: r.restock } };
    }
    case "transfer": {
      const { action, transfer: t } = item.payload;
      return { kind: "transfer", ...base, payload: { action, id: t.id, number: t.number, sourceId: t.sourceId, destinationId: t.destinationId, lines: t.lines.map((l) => ({ productId: l.productId, name: l.name, sku: l.sku, quantity: l.quantity })) } };
    }
    case "product": {
      const p = item.payload;
      return { kind: "product", ...base, payload: { id: p.id, name: p.name, sku: p.sku, ...(p.barcode ? { barcode: p.barcode } : {}), category: p.category, purchasePrice: p.purchasePrice, sellingPrice: p.sellingPrice, reorderLevel: p.reorderLevel, active: p.active } };
    }
    case "warehouse": {
      const w = item.payload;
      return { kind: "warehouse", ...base, payload: { id: w.id, name: w.name, code: w.code, active: w.active } };
    }
    default:
      return null; // users change only through the online admin screens
  }
}

/** Ids of the movements an item produced, matching the ids the server derives (see ledger.ts). */
function movementIds(item: OutboxItem): string[] {
  const seq = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
  switch (item.kind) {
    case "movement": return [item.payload.transactionId];
    case "bill": return seq(item.payload.lines.length, `${item.payload.id}:`);
    case "return": return seq(item.payload.lines.length, `${item.payload.id}:`);
    case "transfer": {
      const { action, transfer: t } = item.payload;
      return action === "dispatch" ? seq(t.lines.length, `${t.id}:d:`) : action === "receive" ? seq(t.lines.length, `${t.id}:r:`) : [];
    }
    default: return [];
  }
}

async function markEntity(item: OutboxItem, sync: SyncState) {
  for (const id of movementIds(item)) await db.movements.update(id, { sync });
  if (item.kind === "bill") await db.bills.update(item.payload.id, { sync });
  else if (item.kind === "return") await db.returns.update(item.payload.id, { sync });
  else if (item.kind === "transfer") await db.transfers.update(item.payload.transfer.id, { sync });
}

async function deviceId(): Promise<string> {
  const have = (await db.meta.get("deviceId"))?.value as string | undefined;
  if (have) return have;
  const id = crypto.randomUUID();
  await db.meta.put({ key: "deviceId", value: id });
  return id;
}

async function release(items: OutboxItem[], bump: boolean) {
  for (const item of items) {
    const attempts = item.attempts + (bump ? 1 : 0);
    await db.outbox.update(item.transactionId, { state: "pending", attempts, ...(bump ? { nextAttemptAt: Date.now() + backoff(attempts) } : {}) });
    await markEntity(item, "pending");
  }
}
async function fail(item: OutboxItem, reason: string) {
  await db.outbox.update(item.transactionId, { state: "failed", lastError: reason });
  await markEntity(item, "failed");
}

async function sendBatch(items: OutboxItem[]): Promise<SyncOutcome> {
  const commands = items.map(toCommand);
  for (const item of items) { await db.outbox.update(item.transactionId, { state: "syncing" }); await markEntity(item, "syncing"); }
  try {
    const { results } = await pushBatch(await deviceId(), commands as Command[]);
    const answers = new Map(results.map((r) => [r.transactionId, r]));
    for (const item of items) {
      const r = answers.get(item.transactionId);
      if (!r) await release([item], true);
      else if (r.status === "accepted") { await markEntity(item, "synced"); await db.outbox.delete(item.transactionId); }
      else await fail(item, r.reason ?? "The server refused this change.");
    }
    return "ok";
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) { await release(items, false); return "signed-out"; }
    if (e instanceof HttpError && (e.status === 400 || e.status === 413)) {
      // One bad item must not hold up the good ones: try them singly, and fail only the one the server cannot accept.
      if (items.length > 1) {
        for (const item of items) { const o = await sendBatch([item]); if (o !== "ok") return o; }
        return "ok";
      }
      await fail(items[0], "The server refused this change because it isn't valid.");
      return "ok";
    }
    if (e instanceof OfflineError || e instanceof HttpError) { await release(items, true); return "offline"; }
    await release(items, true);
    throw e;
  }
}

/** Sends everything that is due. Rejected items stay visible as `failed`; nothing is ever deleted unless the server accepted it.
 * One send at a time: a second caller (a button, an invite that needs its warehouse on the server) joins the one already running. */
let pushing: Promise<SyncOutcome> | null = null;
export function pushOutbox(): Promise<SyncOutcome> {
  return (pushing ??= pushAll().finally(() => { pushing = null; }));
}

async function pushAll(): Promise<SyncOutcome> {
  await db.outbox.filter((i) => i.kind === "user").delete(); // kind is not indexed
  for (;;) {
    const now = Date.now();
    const due = (await db.outbox.where("state").equals("pending").and((i) => i.nextAttemptAt <= now).sortBy("createdAt")).slice(0, BATCH);
    if (due.length === 0) return "ok";
    const bad = due.filter((i) => toCommand(i) === null);
    for (const item of bad) await fail(item, "This kind of change can't be sent from this device.");
    const sendable = due.filter((i) => !bad.includes(i));
    if (sendable.length === 0) continue;
    const outcome = await sendBatch(sendable);
    if (outcome !== "ok") return outcome;
  }
}

const unseq = <T extends { seq: number }>(row: T): Omit<T, "seq"> => { const { seq, ...rest } = row; void seq; return rest; };
const key = (productId: string, warehouseId: string) => `${productId}|${warehouseId}`;

/** Stock keys that still have an unsent local change, so the server's older balance does not undo it. */
function dirtyStock(waiting: OutboxItem[]): Set<string> {
  const keys = new Set<string>();
  for (const i of waiting) {
    if (i.kind === "movement") keys.add(key(i.payload.productId, i.payload.warehouseId));
    else if (i.kind === "bill") i.payload.lines.forEach((l) => keys.add(key(l.productId, i.payload.warehouseId)));
    else if (i.kind === "return") i.payload.lines.forEach((l) => keys.add(key(l.productId, i.payload.warehouseId)));
    else if (i.kind === "transfer") {
      const { action, transfer: t } = i.payload;
      if (action === "dispatch") t.lines.forEach((l) => keys.add(key(l.productId, t.sourceId)));
      if (action === "receive") t.lines.forEach((l) => keys.add(key(l.productId, t.destinationId)));
    }
  }
  return keys;
}

/** Folds one pull page into the local database. The server is the truth, except where this device has a change it has not sent yet. */
async function merge(res: PullResponse) {
  await db.transaction("rw", [db.products, db.warehouses, db.stock, db.movements, db.bills, db.returns, db.transfers, db.users, db.outbox, db.meta], async () => {
    const open = await db.outbox.where("state").anyOf("pending", "syncing", "failed").toArray();
    const mine = (kind: OutboxItem["kind"]) => new Set(open.filter((i) => i.kind === kind).map((i) => (i.payload as { id?: string }).id).filter(Boolean) as string[]);
    const dirtyProducts = mine("product"), dirtyWarehouses = mine("warehouse");
    const dirtyKeys = dirtyStock(open.filter((i) => i.state !== "failed"));

    for (const p of res.products) {
      if (dirtyProducts.has(p.id)) continue;
      const clash = await db.products.where("sku").equals(p.sku).first();
      if (clash && clash.id !== p.id) { if (dirtyProducts.has(clash.id)) continue; await db.products.delete(clash.id); }
      const local = await db.products.get(p.id);
      const next: Product = { id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, category: p.category, purchasePrice: p.purchasePrice ?? 0, sellingPrice: p.sellingPrice, reorderLevel: p.reorderLevel, active: p.active, image: local?.image, updatedAt: Date.now() };
      await db.products.put(next);
    }
    for (const w of res.warehouses) if (!dirtyWarehouses.has(w.id)) await db.warehouses.put({ id: w.id, name: w.name, code: w.code, active: w.active });
    for (const s of res.stock) if (!dirtyKeys.has(key(s.productId, s.warehouseId))) await db.stock.put({ productId: s.productId, warehouseId: s.warehouseId, quantity: s.quantity });

    // Rows this device is still sending (sync is not "synced") are never replaced.
    const busy = (local?: { sync: SyncState }) => local !== undefined && local.sync !== "synced";
    for (const m of res.movements) if (!busy(await db.movements.get(m.transactionId))) await db.movements.put({ ...unseq(m), sync: "synced" });
    for (const b of res.bills) if (!busy(await db.bills.get(b.id))) await db.bills.put({ ...unseq(b), sync: "synced" });
    for (const r of res.returns) if (!busy(await db.returns.get(r.id))) await db.returns.put({ ...unseq(r), sync: "synced" });
    for (const t of res.transfers) if (!busy(await db.transfers.get(t.id))) await db.transfers.put({ ...unseq(t), sync: "synced" });

    for (const u of res.users) {
      const clash = await db.users.where("username").equals(u.email).first();
      if (clash && clash.id !== u.id) await db.users.delete(clash.id);
      const local = await db.users.get(u.id);
      const next: AppUser = { id: u.id, name: u.name, username: u.email, email: u.email, role: u.role, warehouseIds: u.warehouseIds, active: u.active, createdAt: local?.createdAt ?? Date.now(), jobTitle: u.jobTitle, invitedByName: u.invitedByName, joinedAt: u.joinedAt };
      await db.users.put(next);
    }
    if (res.userIds) { const keep = new Set(res.userIds); for (const id of await db.users.toCollection().primaryKeys()) if (!keep.has(id)) await db.users.delete(id); }
    const prev = ((await db.meta.get("cursor"))?.value as number | undefined) ?? 0;
    await db.meta.put({ key: "cursor", value: Math.max(prev, res.cursor) });
  });
}

export async function pullChanges(): Promise<SyncOutcome> {
  let cursor = Math.max(0, (((await db.meta.get("cursor"))?.value as number | undefined) ?? 0) - OVERLAP);
  try {
    for (let page = 0; page < 1000; page++) {
      const res = await pullPage(cursor);
      await merge(res);
      cursor = res.cursor;
      if (!res.hasMore) break;
    }
    return "ok";
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) return "signed-out";
    if (e instanceof OfflineError || e instanceof HttpError) return "offline";
    throw e;
  }
}

let inflight: Promise<SyncOutcome> | null = null;
/** Push then pull, one run at a time: every trigger (startup, after a write, back online, a button) can call this freely. */
export function syncNow(): Promise<SyncOutcome> {
  return (inflight ??= (async () => {
    try {
      const pushed = await pushOutbox();
      return pushed === "ok" ? await pullChanges() : pushed;
    } finally {
      inflight = null;
    }
  })());
}

/** A tab closed mid-send leaves items `syncing`; at startup they go back to the queue (the server dedupes by id, so resending is safe). */
export async function recoverInterrupted() {
  const stuck = await db.outbox.where("state").equals("syncing").toArray();
  await release(stuck, false);
}

/** Manual retry for items the server refused, after the cause (e.g. missing stock) has been fixed. */
export async function retryFailed() {
  const failed = await db.outbox.where("state").equals("failed").toArray();
  for (const item of failed) {
    await db.outbox.update(item.transactionId, { state: "pending", attempts: 0, nextAttemptAt: Date.now(), lastError: undefined });
    await markEntity(item, "pending");
  }
}

/**
 * Throws away a refused new warehouse or product, and the local row the server never accepted. Other refused changes (sales,
 * stock, transfers) already moved local stock, so they can only be retried once the cause is fixed.
 */
export async function discardFailed(transactionId: string) {
  const item = await db.outbox.get(transactionId);
  if (!item || item.state !== "failed") return;
  if (item.kind !== "warehouse" && item.kind !== "product") throw new Error("This kind of change can't be discarded. Fix the cause, then retry it.");
  const key = item.payload.id;
  const field = item.kind === "warehouse" ? "warehouseId" : "productId";
  const used = (await db.stock.filter((s) => s[field] === key).count()) + (await db.movements.filter((m) => m[field] === key).count());
  if (used > 0) throw new Error("This already has stock or history on this device, so it can't be discarded.");
  await db.transaction("rw", db.outbox, item.kind === "warehouse" ? db.warehouses : db.products, async () => {
    await (item.kind === "warehouse" ? db.warehouses : db.products).delete(key);
    await db.outbox.delete(transactionId);
  });
}
