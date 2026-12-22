import mongoose, { type ClientSession } from "mongoose";
import type { Command, PushResult } from "@/lib/validation/sync";
import { AuthError } from "../auth";
import { audit, nextNo, nextSeq } from "../ledger-base";
import { BillModel, MovementModel, ProductModel, ReceiptModel, ReturnModel, StockModel, TransferModel, WarehouseModel } from "../models";
import { canUseWarehouse, type Me } from "../session";
import { patchProduct, saveProduct, saveWarehouse } from "./catalogue";

type S = ClientSession;
/** A business "no" (not enough stock, not allowed...). The command is answered `rejected`, nothing is applied, the batch carries on. */
class Reject extends Error {}
const no = (m: string) => new Reject(m);
const DENIED = "Your account can't do this.";
const round2 = (n: number) => Math.round(n * 100) / 100;
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;

/** Moves one balance. A removal only matches while enough is on hand, so two racing sales can never both take the last unit. */
async function applyDelta(productId: string, warehouseId: string, delta: number, seq: number, s: S, name?: string) {
  if (delta > 0) {
    await StockModel.updateOne({ productId, warehouseId }, { $inc: { quantity: delta }, $set: { seq } }, { upsert: true, session: s });
    return;
  }
  const r = await StockModel.updateOne({ productId, warehouseId, quantity: { $gte: -delta } }, { $inc: { quantity: delta }, $set: { seq } }, { session: s });
  if (r.modifiedCount === 0) {
    const have = (await StockModel.findOne({ productId, warehouseId }).session(s).lean())?.quantity ?? 0;
    throw no(`${name ? `${name}: only` : "Only"} ${have} in stock in this warehouse.`);
  }
}

interface Mv { _id: string; productId: string; warehouseId: string; type: string; quantityDelta: number; reason?: string; reference?: string; clientCreatedAt: number; name?: string }
/** The only way stock changes: one immutable movement plus its balance change, in the caller's transaction. */
async function addMovement(me: Me, deviceId: string, m: Mv, s: S) {
  const seq = await nextSeq(s);
  await applyDelta(m.productId, m.warehouseId, m.quantityDelta, seq, s, m.name);
  const doc: Partial<Mv> = { ...m };
  delete doc.name;
  await MovementModel.create([{ ...doc, userId: me.id, deviceId, seq }], { session: s });
}

async function openWarehouse(id: string, s: S) {
  const w = await WarehouseModel.findById(id).session(s).lean();
  if (!w) throw no("That warehouse doesn't exist.");
  if (w.active === false) throw no(`${w.name} is closed.`);
  return w;
}
async function productMap(ids: string[], s: S) {
  return new Map((await ProductModel.find({ _id: { $in: ids } }).session(s).lean()).map((p) => [p._id, p]));
}
/** Sum duplicate lines of one product so limits are checked on the real total. */
const sumBy = (lines: { productId: string; quantity: number }[]) => lines.reduce((m, l) => m.set(l.productId, (m.get(l.productId) ?? 0) + l.quantity), new Map<string, number>());

/** Mongoose types sub-document arrays loosely; this is what Line in models.ts really holds. */
type LineDoc = { productId: string; name?: string | null; sku?: string | null; quantity: number; unitPrice?: number | null };
const linesOf = (d: { lines: unknown }) => d.lines as LineDoc[];

type Of<K extends Command["kind"]> = Extract<Command, { kind: K }>;

async function doMovement(me: Me, dev: string, cmd: Of<"movement">, s: S) {
  const p = cmd.payload;
  if (me.role !== "owner") throw no(DENIED);
  const okSign = p.type === "stock_out" ? p.quantityDelta < 0 : p.type === "adjustment" ? true : p.quantityDelta > 0;
  if (!okSign) throw no("That quantity points the wrong way for this kind of change.");
  if (p.type === "adjustment" && !p.reason?.trim()) throw no("Say why you're adjusting this stock.");
  if (await MovementModel.exists({ _id: p.transactionId }).session(s)) return;
  await openWarehouse(p.warehouseId, s);
  if (!(await ProductModel.exists({ _id: p.productId }).session(s))) throw no("That product doesn't exist.");
  await addMovement(me, dev, { _id: p.transactionId, productId: p.productId, warehouseId: p.warehouseId, type: p.type, quantityDelta: p.quantityDelta, reason: p.reason, reference: p.reference, clientCreatedAt: cmd.clientCreatedAt }, s);
  if (p.type === "adjustment") await audit(s, me.id, "stock.adjust", "movement", p.transactionId, { productId: p.productId, warehouseId: p.warehouseId, delta: p.quantityDelta, reason: p.reason });
}

async function doBill(me: Me, dev: string, cmd: Of<"bill">, s: S) {
  const b = cmd.payload;
  if (me.role !== "owner" && (b.kind !== "sale" || !canUseWarehouse(me, b.warehouseId))) throw no(DENIED);
  if (await BillModel.exists({ _id: b.id }).session(s)) return;
  const wh = await openWarehouse(b.warehouseId, s);
  // The server owns the official number. What the device sent is only its temporary label.
  const billNo = await nextNo(s, `${b.kind === "sale" ? "S" : "P"}-${wh.code}`);
  const prods = await productMap(b.lines.map((l) => l.productId), s);
  const lines = b.lines.map((l) => {
    const p = prods.get(l.productId);
    if (!p) throw no("A product on this bill doesn't exist.");
    if (p.active === false) throw no(`${p.name} is no longer sold.`);
    // Names and SKUs always come from the catalogue. Salesmen can't set prices: their sales use today's selling price.
    return { productId: p._id, name: p.name, sku: p.sku, quantity: l.quantity, unitPrice: me.role === "owner" ? l.unitPrice : p.sellingPrice };
  });
  for (const [i, l] of lines.entries()) {
    await addMovement(me, dev, { _id: `${b.id}:${i}`, productId: l.productId, warehouseId: b.warehouseId, type: b.kind === "sale" ? "stock_out" : "stock_in", quantityDelta: b.kind === "sale" ? -l.quantity : l.quantity, reference: billNo, clientCreatedAt: cmd.clientCreatedAt, name: l.name }, s);
  }
  await BillModel.create([{ _id: b.id, kind: b.kind, billNo, clientNo: b.billNo, warehouseId: b.warehouseId, lines, total: round2(lines.reduce((n, l) => n + l.quantity * l.unitPrice, 0)), createdBy: me.id, clientCreatedAt: cmd.clientCreatedAt, seq: await nextSeq(s) }], { session: s });
}

async function doReturn(me: Me, dev: string, cmd: Of<"return">, s: S) {
  const r = cmd.payload;
  if (!canUseWarehouse(me, r.warehouseId)) throw no(DENIED);
  if (await ReturnModel.exists({ _id: r.id }).session(s)) return;
  if (r.restock) await openWarehouse(r.warehouseId, s); // a closed warehouse takes no more stock, whatever the route
  // Touching the bill first makes two simultaneous returns against it conflict, so the "still returnable" check below can't be raced.
  const bill = await BillModel.findOneAndUpdate({ _id: r.billId, kind: "sale", warehouseId: r.warehouseId }, { $inc: { rev: 1 } }, { returnDocument: "after", session: s }).lean();
  if (!bill) throw no("That sale isn't on the server.");
  const returnNo = await nextNo(s, `R-${(await WarehouseModel.findById(r.warehouseId).session(s).lean())?.code ?? "WH"}`);
  const billLines = linesOf(bill), sold = sumBy(billLines);
  const done = sumBy((await ReturnModel.find({ billId: r.billId }).session(s).lean()).flatMap(linesOf));
  const want = sumBy(r.lines);
  const price = new Map(billLines.map((l) => [l.productId, l]));
  for (const [pid, q] of want) {
    const left = (sold.get(pid) ?? 0) - (done.get(pid) ?? 0);
    if (q > left) throw no(left <= 0 ? `${price.get(pid)?.name ?? "That product"} was not sold on this bill or is already returned.` : `Only ${left} of ${price.get(pid)?.name} can still be returned.`);
  }
  const lines = [...want].map(([pid, quantity]) => ({ productId: pid, name: price.get(pid)!.name, sku: price.get(pid)!.sku, quantity, unitPrice: price.get(pid)!.unitPrice ?? 0 }));
  if (r.restock) {
    for (const [i, l] of lines.entries()) await addMovement(me, dev, { _id: `${r.id}:${i}`, productId: l.productId, warehouseId: r.warehouseId, type: "return", quantityDelta: l.quantity, reference: returnNo, clientCreatedAt: cmd.clientCreatedAt }, s);
  }
  await ReturnModel.create([{ _id: r.id, returnNo, billId: r.billId, billNo: bill.billNo, warehouseId: r.warehouseId, lines, total: round2(lines.reduce((n, l) => n + l.quantity * l.unitPrice, 0)), reason: r.reason, restock: r.restock, createdBy: me.id, clientCreatedAt: cmd.clientCreatedAt, seq: await nextSeq(s) }], { session: s });
}

async function doTransfer(me: Me, dev: string, cmd: Of<"transfer">, s: S) {
  const p = cmd.payload;
  // A salesman may only take delivery (receive) of a transfer headed to one of their own warehouses; everything else is the admin's.
  if (me.role !== "owner" && p.action !== "receive") throw no(DENIED);
  const cur = await TransferModel.findById(p.id).session(s);
  const step = (set: Record<string, unknown>) => nextSeq(s).then((seq) => TransferModel.updateOne({ _id: p.id }, { $set: { ...set, seq } }, { session: s }));
  if (p.action === "create") {
    if (cur) return;
    if (p.sourceId === p.destinationId) throw no("Pick two different warehouses.");
    const src = await openWarehouse(p.sourceId, s); await openWarehouse(p.destinationId, s);
    const want = sumBy(p.lines), prods = await productMap([...want.keys()], s);
    if (want.size !== p.lines.length) throw no("Each product can appear once.");
    const lines = [...want].map(([pid, quantity]) => { const pr = prods.get(pid); if (!pr) throw no("A product on this transfer doesn't exist."); return { productId: pid, name: pr.name, sku: pr.sku, quantity }; });
    await TransferModel.create([{ _id: p.id, number: await nextNo(s, `T-${src.code}`), sourceId: p.sourceId, destinationId: p.destinationId, lines, status: "draft", createdBy: me.id, seq: await nextSeq(s) }], { session: s });
    await audit(s, me.id, "transfer.create", "transfer", p.id, { from: p.sourceId, to: p.destinationId });
    return;
  }
  if (!cur) throw no("That transfer isn't on the server.");
  if (me.role !== "owner" && !me.warehouseIds.includes(cur.destinationId)) throw no(DENIED);
  // Lines and warehouses always come from the stored transfer, never from the command.
  if (p.action === "dispatch") {
    if (cur.status === "dispatched" || cur.status === "received") return;
    if (cur.status !== "draft") throw no(`This transfer is ${cur.status}.`);
    for (const [i, l] of linesOf(cur).entries()) await addMovement(me, dev, { _id: `${p.id}:d:${i}`, productId: l.productId, warehouseId: cur.sourceId, type: "transfer_dispatch", quantityDelta: -l.quantity, reference: cur.number, clientCreatedAt: cmd.clientCreatedAt, name: l.name ?? undefined }, s);
    await step({ status: "dispatched", dispatchedBy: me.id, dispatchedAt: new Date() });
  } else if (p.action === "receive") {
    if (cur.status === "received") return;
    if (cur.status !== "dispatched") throw no(cur.status === "draft" ? "Dispatch this transfer first." : `This transfer is ${cur.status}.`);
    await openWarehouse(cur.destinationId, s);
    for (const [i, l] of linesOf(cur).entries()) await addMovement(me, dev, { _id: `${p.id}:r:${i}`, productId: l.productId, warehouseId: cur.destinationId, type: "transfer_receipt", quantityDelta: l.quantity, reference: cur.number, clientCreatedAt: cmd.clientCreatedAt }, s);
    await step({ status: "received", receivedBy: me.id, receivedAt: new Date() });
  } else {
    if (cur.status === "cancelled") return;
    if (cur.status !== "draft") throw no(`This transfer is already ${cur.status}.`);
    await step({ status: "cancelled", cancelledAt: new Date() });
  }
  await audit(s, me.id, `transfer.${p.action}`, "transfer", p.id);
}

async function dispatch(me: Me, dev: string, cmd: Command, s: S) {
  try {
    switch (cmd.kind) {
      case "movement": return await doMovement(me, dev, cmd, s);
      case "bill": return await doBill(me, dev, cmd, s);
      case "return": return await doReturn(me, dev, cmd, s);
      case "transfer": return await doTransfer(me, dev, cmd, s);
      case "product":
        if ("changes" in cmd.payload) await patchProduct(me, cmd.payload, s);
        else await saveProduct(me, cmd.payload, "upsert", s);
        return;
      case "warehouse": await saveWarehouse(me, cmd.payload, "upsert", s); return;
    }
  } catch (e) {
    if (e instanceof AuthError && e.status !== 429) throw no(e.message); // catalogue rules (owner only, duplicate SKU) are business answers here
    throw e;
  }
}

/**
 * Applies one client command exactly once. A repeat of an accepted command returns the stored answer and changes nothing.
 * A business refusal is answered `rejected` (stored for the owner to inspect) and can be sent again later; a database or network
 * failure is thrown so the client retries with backoff.
 */
export async function applyCommand(me: Me, deviceId: string, cmd: Command): Promise<PushResult> {
  const id = cmd.transactionId;
  for (let attempt = 0; ; attempt++) {
    const s = await mongoose.startSession();
    try {
      let out: PushResult | undefined;
      await s.withTransaction(async () => {
        const prior = await ReceiptModel.findById(id).session(s).lean();
        if (prior && prior.userId !== me.id) throw no("That transaction id is already used.");
        if (prior?.status === "accepted") { out = { transactionId: id, status: "accepted" }; return; }
        await dispatch(me, deviceId, cmd, s);
        await ReceiptModel.updateOne({ _id: id }, { $set: { deviceId, userId: me.id, status: "accepted", processedAt: new Date() }, $unset: { reason: "" } }, { upsert: true, session: s });
        out = { transactionId: id, status: "accepted" };
      });
      return out!;
    } catch (e) {
      if (e instanceof Reject) {
        // Outside the aborted transaction, never downgrading an accepted receipt, and never rewriting another user's (the upsert then hits the unique id and is ignored).
        const before = await ReceiptModel.findOneAndUpdate({ _id: id, userId: me.id, status: { $ne: "accepted" } }, { $set: { deviceId, userId: me.id, status: "rejected", reason: e.message, processedAt: new Date() } }, { upsert: true, returnDocument: "before" })
          .then((r) => ({ ok: true as const, r }), (x) => { if (isDup(x)) return { ok: false as const, r: null }; throw x; });
        // One audit row per distinct refusal: a device that keeps resending the same refused command must not grow the log each time.
        if (before.ok && (!before.r || before.r.reason !== e.message)) await audit(null, me.id, "sync.reject", cmd.kind, id, { reason: e.message });
        return { transactionId: id, status: "rejected", reason: e.message };
      }
      if (isDup(e) && attempt < 2) continue; // two first-ever writers raced on a unique key: the next pass sees the winner
      throw e;
    } finally {
      await s.endSession();
    }
  }
}
