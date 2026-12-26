import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Command } from "@/lib/validation/sync";
import { resetDb } from "../test-session";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
const run = process.env.MONGODB_URI ? test : test.skip;
const L = () => import("./ledger");
const M = () => import("../models");

const owner = { id: "o-1", name: "Owner", email: "o@example.com", role: "owner" as const, warehouseIds: [] as string[] };
const clerk = { id: "c-1", name: "Clerk", email: "c@example.com", role: "warehouse" as const, warehouseIds: ["w-1"] };
const id = () => crypto.randomUUID();

const move = (productId: string, warehouseId: string, quantityDelta: number, type: "stock_in" | "stock_out" | "adjustment" | "opening" = "stock_in", extra: { reason?: string } = {}, tid = id()): Command =>
  ({ kind: "movement", transactionId: tid, clientCreatedAt: 1, payload: { transactionId: tid, productId, warehouseId, type, quantityDelta, ...extra } });
const line = (productId: string, quantity: number, unitPrice = 9) => ({ productId, name: "client name", sku: "client-sku", quantity, unitPrice });
const bill = (warehouseId: string, lines: ReturnType<typeof line>[], kind: "sale" | "purchase" = "sale", billId = id(), tid = billId): Command =>
  ({ kind: "bill", transactionId: tid, clientCreatedAt: 1, payload: { id: billId, kind, billNo: "S-WH1-0001", warehouseId, lines } });
const ret = (billId: string, warehouseId: string, lines: ReturnType<typeof line>[], restock = true, rid = id()): Command =>
  ({ kind: "return", transactionId: rid, clientCreatedAt: 1, payload: { id: rid, returnNo: "R-1", billId, billNo: "S-WH1-0001", warehouseId, lines, reason: "other", restock } });
const xfer = (action: "create" | "dispatch" | "receive" | "cancel", tid: string, lines = [{ productId: "p-1", name: "x", sku: "x", quantity: 4 }]): Command =>
  ({ kind: "transfer", transactionId: id(), clientCreatedAt: 1, payload: { action, id: tid, number: "T-1", sourceId: "w-1", destinationId: "w-2", lines } });

const qty = async (productId: string, warehouseId: string) => (await (await M()).StockModel.findOne({ productId, warehouseId }).lean())?.quantity ?? 0;
const apply = async (me: typeof owner | typeof clerk, cmd: Command) => (await L()).applyCommand(me, "dev-1", cmd);

beforeAll(async () => {
  if (!process.env.MONGODB_URI) return;
  await mongoose.connect(process.env.MONGODB_URI, { dbName: "northstock_test" }); // never the real database
  await resetDb(true);
});
afterAll(async () => {
  if (!process.env.MONGODB_URI) return;
  await resetDb(true);
  await mongoose.disconnect();
});
beforeEach(async () => {
  if (!process.env.MONGODB_URI) return;
  await resetDb();
  const m = await M();
  await m.WarehouseModel.create([{ _id: "w-1", name: "Main", code: "WH1" }, { _id: "w-2", name: "Second", code: "WH2" }, { _id: "w-3", name: "Closed", code: "WH3", active: false }]);
  await m.ProductModel.create([
    { _id: "p-1", name: "Lamp", sku: "L1", purchasePrice: 5, sellingPrice: 9 },
    { _id: "p-2", name: "Old lamp", sku: "L2", purchasePrice: 5, sellingPrice: 9, active: false },
  ]);
});

run("the same transactionId twice creates one movement and gives the same answer", async () => {
  const c = move("p-1", "w-1", 5);
  const [a, b] = [await apply(owner, c), await apply(owner, c)];
  expect(a).toEqual(b);
  expect(a.status).toBe("accepted");
  expect(await (await M()).MovementModel.countDocuments()).toBe(1);
  expect(await qty("p-1", "w-1")).toBe(5);
});

run("the same transactionId sent in parallel is applied once", async () => {
  const c = move("p-1", "w-1", 5);
  const rs = await Promise.all([apply(owner, c), apply(owner, c), apply(owner, c)]);
  expect(rs.every((r) => r.status === "accepted")).toBe(true);
  expect(await qty("p-1", "w-1")).toBe(5);
});

run("stock-out beyond the balance is rejected with a reason and no movement", async () => {
  await apply(owner, move("p-1", "w-1", 3));
  const r = await apply(owner, move("p-1", "w-1", -4, "stock_out"));
  expect(r).toMatchObject({ status: "rejected", reason: expect.stringContaining("Only 3") });
  expect(await qty("p-1", "w-1")).toBe(3);
  expect(await (await M()).MovementModel.countDocuments()).toBe(1);
});

run("two parallel sales for the last unit: one wins, stock is exactly 0", async () => {
  await apply(owner, move("p-1", "w-1", 1));
  const rs = await Promise.all([apply(clerk, bill("w-1", [line("p-1", 1)])), apply(clerk, bill("w-1", [line("p-1", 1)]))]);
  expect(rs.map((r) => r.status).sort()).toEqual(["accepted", "rejected"]);
  expect(await qty("p-1", "w-1")).toBe(0);
});

run("a rejected command can be retried after the cause is fixed", async () => {
  const c = bill("w-1", [line("p-1", 2)]);
  expect((await apply(clerk, c)).status).toBe("rejected");
  await apply(owner, move("p-1", "w-1", 5));
  expect((await apply(clerk, c)).status).toBe("accepted");
  expect(await qty("p-1", "w-1")).toBe(3);
});

run("a salesman can only sell in assigned warehouses and cannot do owner work", async () => {
  await apply(owner, move("p-1", "w-1", 5));
  await apply(owner, move("p-1", "w-2", 5));
  expect((await apply(clerk, bill("w-2", [line("p-1", 1)]))).status).toBe("rejected");
  expect((await apply(clerk, bill("w-1", [line("p-1", 1)], "purchase"))).status).toBe("rejected");
  expect((await apply(clerk, move("p-1", "w-1", 100))).status).toBe("rejected");
  expect((await apply(clerk, xfer("create", id()))).status).toBe("rejected");
  const p = { id: "p-9", name: "X", sku: "X9", category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 0, active: true };
  expect((await apply(clerk, { kind: "product", transactionId: id(), clientCreatedAt: 1, payload: p })).status).toBe("rejected");
  expect((await apply(clerk, { kind: "warehouse", transactionId: id(), clientCreatedAt: 1, payload: { id: "w-9", name: "X", code: "WH9", active: true } })).status).toBe("rejected");
  expect(await qty("p-1", "w-1")).toBe(5);
  expect(await qty("p-1", "w-2")).toBe(5);
  expect((await apply(owner, { kind: "product", transactionId: id(), clientCreatedAt: 1, payload: p })).status).toBe("accepted");
});

run("a salesman's sale uses the server price and name, never the client's", async () => {
  await apply(owner, move("p-1", "w-1", 5));
  const b = bill("w-1", [line("p-1", 2, 0.01)]);
  expect((await apply(clerk, b)).status).toBe("accepted");
  const saved = await (await M()).BillModel.findById((b as { payload: { id: string } }).payload.id).lean();
  expect(saved?.total).toBe(18);
  expect(saved?.lines[0]).toMatchObject({ unitPrice: 9, name: "Lamp", sku: "L1" });
  expect(saved?.createdBy).toBe("c-1");
});

run("unknown, inactive or closed things are rejected", async () => {
  await apply(owner, move("p-1", "w-1", 5));
  expect((await apply(clerk, bill("w-1", [line("nope", 1)]))).status).toBe("rejected");
  expect((await apply(owner, bill("w-1", [line("p-2", 1)]))).status).toBe("rejected"); // inactive product
  expect((await apply(owner, move("p-1", "w-3", 5))).status).toBe("rejected"); // inactive warehouse
  expect((await apply(owner, move("p-1", "nope", 5))).status).toBe("rejected");
});

run("an adjustment needs a reason and cannot push stock below zero", async () => {
  await apply(owner, move("p-1", "w-1", 5));
  expect((await apply(owner, move("p-1", "w-1", -1, "adjustment"))).status).toBe("rejected");
  expect((await apply(owner, move("p-1", "w-1", -9, "adjustment", { reason: "count" }))).status).toBe("rejected");
  expect((await apply(owner, move("p-1", "w-1", -2, "adjustment", { reason: "broken" }))).status).toBe("accepted");
  expect(await qty("p-1", "w-1")).toBe(3);
  expect(await mongoose.connection.db!.collection("auditlogs").countDocuments({ action: "stock.adjust" })).toBe(1);
});

run("an admin's return restocks once, cannot exceed what was sold, and a made-up bill is refused", async () => {
  await apply(owner, move("p-1", "w-1", 5));
  const b = bill("w-1", [line("p-1", 3)]);
  await apply(clerk, b);
  const billId = (b as { payload: { id: string } }).payload.id;
  expect(await qty("p-1", "w-1")).toBe(2);
  const r1 = ret(billId, "w-1", [line("p-1", 2)]);
  expect((await apply(owner, r1)).status).toBe("accepted");
  expect((await apply(owner, r1)).status).toBe("accepted"); // replay
  expect(await qty("p-1", "w-1")).toBe(4);
  expect((await apply(owner, ret(billId, "w-1", [line("p-1", 2)]))).status).toBe("rejected"); // only 1 left to return
  expect((await apply(owner, ret("no-such-bill", "w-1", [line("p-1", 1)]))).status).toBe("rejected");
  expect((await apply(owner, ret(billId, "w-1", [line("p-1", 1)], false))).status).toBe("accepted"); // faulty: refund, no restock
  expect(await qty("p-1", "w-1")).toBe(4);
});

run("a restocked return is refused once the warehouse is closed, a refund-only return is not", async () => {
  const m = await M();
  await apply(owner, move("p-1", "w-1", 5));
  const b = bill("w-1", [line("p-1", 3)]);
  await apply(clerk, b);
  const billId = (b as { payload: { id: string } }).payload.id;
  await m.WarehouseModel.updateOne({ _id: "w-1" }, { active: false });
  try {
    expect((await apply(clerk, ret(billId, "w-1", [line("p-1", 1)]))).status).toBe("rejected");
    expect(await qty("p-1", "w-1")).toBe(2);
    expect((await apply(clerk, ret(billId, "w-1", [line("p-1", 1)], false))).status).toBe("accepted");
  } finally {
    await m.WarehouseModel.updateOne({ _id: "w-1" }, { active: true });
  }
});

run("reusing someone else's rejected transaction id does not take over their receipt", async () => {
  const m = await M();
  const tid = id();
  expect((await apply(owner, move("p-1", "nope", 5, "stock_in", {}, tid))).status).toBe("rejected");
  expect((await apply(clerk, move("p-1", "w-1", 1, "stock_in", {}, tid))).status).toBe("rejected");
  const r = await m.ReceiptModel.findById(tid).lean();
  expect(r?.userId).toBe("o-1");
  // the owner's own retry is still judged on its merits
  expect((await apply(owner, move("p-1", "nope", 5, "stock_in", {}, tid))).status).toBe("rejected");
});

run("a refused command that is sent again writes one audit row, not one per attempt", async () => {
  const m = await M();
  const bad = move("p-1", "nope", 5);
  for (let i = 0; i < 3; i++) expect((await apply(owner, bad)).status).toBe("rejected");
  expect(await m.AuditLogModel.countDocuments({ action: "sync.reject" })).toBe(1);
});

run("a transfer moves stock once: draft, dispatch, receive, and replays change nothing", async () => {
  await apply(owner, move("p-1", "w-1", 10));
  const t = id();
  const dispatch = xfer("dispatch", t), receive = xfer("receive", t);
  expect((await apply(owner, xfer("create", t))).status).toBe("accepted");
  expect(await qty("p-1", "w-1")).toBe(10);
  expect((await apply(owner, receive)).status).toBe("rejected"); // not dispatched yet
  expect((await apply(owner, dispatch)).status).toBe("accepted");
  expect((await apply(owner, dispatch)).status).toBe("accepted");
  expect((await apply(owner, xfer("dispatch", t))).status).toBe("accepted"); // another id, same step: still once
  expect(await qty("p-1", "w-1")).toBe(6);
  expect(await qty("p-1", "w-2")).toBe(0);
  expect((await apply(owner, receive)).status).toBe("accepted");
  expect((await apply(owner, xfer("receive", t))).status).toBe("accepted");
  expect(await qty("p-1", "w-2")).toBe(4);
  expect((await apply(owner, xfer("cancel", t))).status).toBe("rejected");
});

run("a salesman can receive a dispatched transfer into their own warehouse and do nothing else with transfers", async () => {
  const shop = { ...clerk, id: "c-2", warehouseIds: ["w-2"] }; // works at the destination
  await apply(owner, move("p-1", "w-1", 10));
  const t = id(), t2 = id();
  expect((await apply(shop, xfer("create", t2))).status).toBe("rejected");
  await apply(owner, xfer("create", t));
  expect((await apply(shop, xfer("dispatch", t))).status).toBe("rejected");
  expect((await apply(shop, xfer("cancel", t))).status).toBe("rejected");
  expect((await apply(shop, xfer("receive", t))).status).toBe("rejected"); // still a draft: nothing was sent yet
  await apply(owner, xfer("dispatch", t));
  expect((await apply(clerk, xfer("receive", t))).status).toBe("rejected"); // works at the source, not the destination
  expect(await qty("p-1", "w-2")).toBe(0);
  expect((await apply(shop, xfer("receive", t))).status).toBe("accepted");
  expect(await qty("p-1", "w-2")).toBe(4);
  const m = await M();
  expect((await m.TransferModel.findById(t).lean())?.receivedBy).toBe("c-2"); // who took delivery is recorded
});

run("dispatching more than the source holds is rejected and the transfer stays a draft", async () => {
  await apply(owner, move("p-1", "w-1", 2));
  const t = id();
  await apply(owner, xfer("create", t));
  expect((await apply(owner, xfer("dispatch", t))).status).toBe("rejected");
  expect((await (await M()).TransferModel.findById(t).lean())?.status).toBe("draft");
  expect(await qty("p-1", "w-1")).toBe(2);
});

run("the stored stock always equals the sum of the movement ledger", async () => {
  await apply(owner, move("p-1", "w-1", 20));
  await apply(clerk, bill("w-1", [line("p-1", 4)]));
  await apply(owner, bill("w-1", [line("p-1", 6)], "purchase"));
  await apply(owner, move("p-1", "w-1", -3, "adjustment", { reason: "lost" }));
  const t = id();
  await apply(owner, xfer("create", t));
  await apply(owner, xfer("dispatch", t));
  await apply(owner, xfer("receive", t));
  const { MovementModel, StockModel } = await M();
  for (const s of await StockModel.find().lean()) {
    const sum = (await MovementModel.aggregate([{ $match: { productId: s.productId, warehouseId: s.warehouseId } }, { $group: { _id: null, n: { $sum: "$quantityDelta" } } }]))[0]?.n ?? 0;
    expect(s.quantity).toBe(sum);
  }
});

run("a bill resent under a different transaction id is not applied twice", async () => {
  await apply(owner, move("p-1", "w-1", 5));
  const b = bill("w-1", [line("p-1", 2)]);
  await apply(clerk, b);
  await apply(clerk, { ...b, transactionId: id() } as Command);
  expect(await qty("p-1", "w-1")).toBe(3);
});

run("another user cannot reuse someone else's transaction id", async () => {
  const c = move("p-1", "w-1", 5);
  await apply(owner, c);
  expect((await apply({ ...owner, id: "o-2" }, c)).status).toBe("rejected");
});

run("the server numbers bills, returns and transfers itself: unique, in order, and a retry uses no number", async () => {
  const a = bill("w-1", [line("p-1", 1)]), b = bill("w-1", [line("p-1", 1)]), c = bill("w-2", [line("p-1", 1)]);
  await apply(owner, move("p-1", "w-1", 9)); await apply(owner, move("p-1", "w-2", 9));
  for (const x of [a, a, b, c]) expect((await apply(owner, x)).status).toBe("accepted"); // a is sent twice
  const m = await M(), no = async (id: string) => (await m.BillModel.findById(id).lean())?.billNo;
  expect([await no(a.transactionId), await no(b.transactionId), await no(c.transactionId)]).toEqual(["S-WH1-0001", "S-WH1-0002", "S-WH2-0001"]);
  expect((await m.BillModel.findById(a.transactionId).lean())?.clientNo).toBe("S-WH1-0001"); // what the device sent, kept for an old receipt
  const r = ret(a.transactionId, "w-1", [line("p-1", 1)]); await apply(owner, r); await apply(owner, r);
  expect((await m.ReturnModel.findById(r.transactionId).lean())).toMatchObject({ returnNo: "R-WH1-0001", billNo: "S-WH1-0001" });
  const [i1, i2] = [id(), id()], t1 = xfer("create", i1), t2 = xfer("create", i2);
  await apply(owner, t1); await apply(owner, t2);
  expect([(await m.TransferModel.findById(i1).lean())?.number, (await m.TransferModel.findById(i2).lean())?.number]).toEqual(["T-WH1-0001", "T-WH1-0002"]);
});
