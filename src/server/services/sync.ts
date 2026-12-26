import type { PushBody, PushResult } from "@/lib/validation/sync";
import { BillModel, MovementModel, ProductModel, ReturnModel, StockModel, TransferModel, UserModel, WarehouseModel } from "../models";
import type { Me } from "../session";
import { toWireProduct, toWireWarehouse } from "./catalogue";
import { nextSeq } from "../ledger-base";
import { applyCommand, type RefundRequest } from "./ledger";
import { toWireUser } from "./users";

/** Applies the batch in order. A refused item is answered and the rest carry on; a database failure throws so the client retries the whole batch (replays are safe). */
export async function pushBatch(me: Me, body: PushBody): Promise<{ results: PushResult[]; requested: RefundRequest[] }> {
  const results: PushResult[] = [], requested: RefundRequest[] = [];
  for (const cmd of body.items) results.push(await applyCommand(me, body.deviceId, cmd, (r) => requested.push(r)));
  return { results, requested };
}

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- lean() rows are mapped field by field below
const ms = (d?: Date | null) => (d ? d.getTime() : undefined);
const lines = (l: Doc[]) => l.map((x) => ({ productId: x.productId, name: x.name, sku: x.sku, quantity: x.quantity, ...(x.unitPrice != null ? { unitPrice: x.unitPrice } : {}) }));

const wire = {
  stock: (s: Doc) => ({ productId: s.productId, warehouseId: s.warehouseId, quantity: s.quantity, seq: s.seq }),
  movement: (m: Doc) => ({ transactionId: m._id, productId: m.productId, warehouseId: m.warehouseId, type: m.type, quantityDelta: m.quantityDelta, reason: m.reason, reference: m.reference, userId: m.userId, clientCreatedAt: m.clientCreatedAt, seq: m.seq }),
  bill: (b: Doc) => ({ id: b._id, kind: b.kind, billNo: b.billNo, clientNo: b.clientNo, customerName: b.customerName ?? undefined, warehouseId: b.warehouseId, lines: lines(b.lines), total: b.total, createdBy: b.createdBy, clientCreatedAt: b.clientCreatedAt, seq: b.seq }),
  ret: (r: Doc) => ({ id: r._id, returnNo: r.returnNo, billId: r.billId, billNo: r.billNo, warehouseId: r.warehouseId, lines: lines(r.lines), total: r.total, reason: r.reason, restock: r.restock, status: r.status ?? "approved", decidedAt: ms(r.decidedAt), decidedByName: r.decidedByName ?? undefined, decisionNote: r.decisionNote ?? undefined, createdBy: r.createdBy, clientCreatedAt: r.clientCreatedAt, seq: r.seq }),
  transfer: (t: Doc) => ({ id: t._id, number: t.number, sourceId: t.sourceId, destinationId: t.destinationId, lines: lines(t.lines), status: t.status, createdBy: t.createdBy, createdAt: ms(t.createdAt), dispatchedBy: t.dispatchedBy, dispatchedAt: ms(t.dispatchedAt), receivedBy: t.receivedBy, receivedAt: ms(t.receivedAt), cancelledAt: ms(t.cancelledAt), seq: t.seq }),
};

const SYNCED = [UserModel, ProductModel, WarehouseModel, StockModel, MovementModel, BillModel, ReturnModel, TransferModel];

/**
 * Rows written before sync existed have no seq, so "seq greater than my cursor" never matches them and a screen would never see
 * them. Give each its place in the counter (oldest first). Only a device's first pull looks, so the normal pull stays cheap.
 */
async function stampUnnumbered() {
  const none = { $or: [{ seq: { $exists: false } }, { seq: 0 }] };
  for (const model of SYNCED) {
    const rows = await (model as typeof ProductModel).find(none).sort({ createdAt: 1 }).select("_id").lean<Doc[]>();
    for (const r of rows) await (model as typeof ProductModel).updateOne({ _id: r._id, ...none }, { $set: { seq: await nextSeq(null) } });
  }
}

/**
 * Everything this person may see that changed after `cursor`. Each collection returns at most `pageSize` rows in seq order; if any
 * fills its page, the cursor stops at the earliest of those pages' last rows and the other collections are cut to match, so the
 * next call continues without skipping anything. Users are few and never paged. Owners see all; a salesman sees no cost price, only
 * their own sales (and returns against them), no purchase bills, no movements, no transfers, no users but themself, and only their warehouses.
 */
export async function pull(me: Me, cursor: number, pageSize = 300) {
  const owner = me.role === "owner";
  if (cursor === 0) await stampUnnumbered();
  const floor = cursor === 0 ? -1 : cursor; // rows never stamped by a service (the first owner's account) still arrive on the first pull
  const after = { seq: { $gt: floor } };
  const mine = owner ? {} : { warehouseId: { $in: me.warehouseIds } };
  const page = <T>(q: Promise<T[]>) => q;
  // A salesman's device holds only their own sales, plus every return against them so "already returned" stays right.
  const ownBills = owner ? [] : await BillModel.distinct("_id", { ...mine, kind: "sale", createdBy: me.id });
  const [products, warehouses, stock, movements, bills, returns, transfers] = await Promise.all([
    page(ProductModel.find(after).sort({ seq: 1 }).limit(pageSize).lean<Doc[]>()),
    page(WarehouseModel.find({ ...after, ...(owner ? {} : { _id: { $in: me.warehouseIds } }) }).sort({ seq: 1 }).limit(pageSize).lean<Doc[]>()),
    page(StockModel.find({ ...after, ...mine }).sort({ seq: 1 }).limit(pageSize).lean<Doc[]>()),
    owner ? page(MovementModel.find(after).sort({ seq: 1 }).limit(pageSize).lean<Doc[]>()) : Promise.resolve([] as Doc[]),
    page(BillModel.find({ ...after, ...mine, ...(owner ? {} : { kind: "sale", createdBy: me.id }) }).sort({ seq: 1 }).limit(pageSize).lean<Doc[]>()),
    page(ReturnModel.find({ ...after, ...mine, ...(owner ? {} : { $or: [{ createdBy: me.id }, { billId: { $in: ownBills } }] }) }).sort({ seq: 1 }).limit(pageSize).lean<Doc[]>()),
    // A salesman only sees what is on its way to, or arrived at, their own warehouses: no drafts, nothing leaving or cancelled.
    page(TransferModel.find({ ...after, ...(owner ? {} : { destinationId: { $in: me.warehouseIds }, status: { $in: ["dispatched", "received"] } }) }).sort({ seq: 1 }).limit(pageSize).lean<Doc[]>()),
  ]);
  const users = await UserModel.find({ ...after, ...(owner ? {} : { _id: me.id }) }).sort({ seq: 1 }).limit(1000).lean<Doc[]>();

  const sets = [products, warehouses, stock, movements, bills, returns, transfers];
  const full = sets.filter((r) => r.length >= pageSize);
  const hasMore = full.length > 0;
  const next = hasMore ? Math.min(...full.map((r) => r[r.length - 1].seq)) : Math.max(cursor, ...sets.flat().map((r) => r.seq), ...users.map((u) => u.seq ?? 0));
  const upTo = (rows: Doc[]) => (hasMore ? rows.filter((r) => r.seq <= next) : rows);

  return {
    cursor: next, hasMore,
    products: upTo(products).map((p) => toWireProduct(p as never, me.role)),
    warehouses: upTo(warehouses).map((w) => toWireWarehouse(w as never)),
    stock: upTo(stock).map(wire.stock),
    movements: upTo(movements).map(wire.movement),
    bills: upTo(bills).map(wire.bill),
    returns: upTo(returns).map(wire.ret),
    transfers: upTo(transfers).map((t) => (owner ? wire.transfer(t) : { ...wire.transfer(t), createdBy: undefined, dispatchedBy: undefined })), // who on staff did what stays with the admin
    userIds: await UserModel.find(owner ? {} : { _id: me.id }).distinct("_id"),
    users: users.filter((u) => !hasMore || (u.seq ?? 0) <= next).map((u) => toWireUser(u as never)),
  };
}

/** Owner-only ledger view, newest first. `before` is the `next` of the previous page. */
export async function movementsPage(opts: { limit: number; before?: number; warehouseId?: string; productId?: string }) {
  const rows = await MovementModel.find({ ...(opts.before !== undefined ? { seq: { $lt: opts.before } } : {}), ...(opts.warehouseId ? { warehouseId: opts.warehouseId } : {}), ...(opts.productId ? { productId: opts.productId } : {}) })
    .sort({ seq: -1 }).limit(opts.limit).lean<Doc[]>();
  return { movements: rows.map(wire.movement), next: rows.length === opts.limit ? rows[rows.length - 1].seq : null };
}
