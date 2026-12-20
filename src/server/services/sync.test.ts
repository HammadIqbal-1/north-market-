import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { makeUser, req, resetDb, signInAs } from "../test-session";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
vi.mock("next/headers", async () => (await import("../test-session")).headersMock);
vi.mock("@/server/mongo", async () => (await import("../test-session")).mongoMock);

const run = process.env.MONGODB_URI ? test : test.skip;
const PUSH = () => import("@/app/api/sync/push/route");
const PULL = () => import("@/app/api/sync/pull/route");
const MOVES = () => import("@/app/api/inventory/movements/route");
const M = () => import("../models");
const id = () => crypto.randomUUID();

let owner = "", clerk = "";
const mv = (productId: string, warehouseId: string, quantityDelta: number, tid = id()) =>
  ({ kind: "movement", transactionId: tid, clientCreatedAt: 1, payload: { transactionId: tid, productId, warehouseId, type: quantityDelta > 0 ? "stock_in" : "stock_out", quantityDelta } });
const push = async (items: unknown[], body: Record<string, unknown> = {}) => (await PUSH()).POST(req("POST", "/api/sync/push", { deviceId: "dev-1", items, ...body }));
const pull = async (cursor: number | string = 0) => (await PULL()).GET(req("GET", `/api/sync/pull?cursor=${cursor}`));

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
  owner = await makeUser("owner");
  clerk = await makeUser("warehouse", ["w-1"]);
  const m = await M();
  const { nextSeq } = await import("../ledger-base");
  await m.CounterModel.deleteMany({});
  // Fixtures take their seq from the real counter, exactly like data written through the services.
  await m.WarehouseModel.create([{ _id: "w-1", name: "Main", code: "WH1", seq: await nextSeq(null) }, { _id: "w-2", name: "Second", code: "WH2", seq: await nextSeq(null) }]);
  await m.ProductModel.create({ _id: "p-1", name: "Lamp", sku: "L1", purchasePrice: 5, sellingPrice: 9, seq: await nextSeq(null) });
  await signInAs(owner);
});

run("no cookie is 401 on push, pull and movements; a salesman is 403 on movements", async () => {
  await signInAs(null);
  expect((await push([mv("p-1", "w-1", 1)])).status).toBe(401);
  expect((await pull()).status).toBe(401);
  expect((await (await MOVES()).GET(req("GET", "/api/inventory/movements"))).status).toBe(401);
  await signInAs(clerk);
  expect((await (await MOVES()).GET(req("GET", "/api/inventory/movements"))).status).toBe(403);
});

run("push applies a batch, answers per item, and one rejected item does not stop the rest", async () => {
  const a = mv("p-1", "w-1", 5), b = mv("p-1", "w-1", -9), c = mv("p-1", "w-2", 2);
  const res = await push([a, b, c]);
  expect(res.status).toBe(200);
  const { results } = await res.json();
  expect(results.map((r: { status: string }) => r.status)).toEqual(["accepted", "rejected", "accepted"]);
  expect(results[1].reason).toMatch(/Only 5/);
  expect((await (await push([a])).json()).results[0].status).toBe("accepted"); // retry: same answer
});

run("push refuses a malformed, oversized or hostile body with 400/413 and no database text", async () => {
  expect((await push([])).status).toBe(400);
  expect((await push(Array(51).fill(mv("p-1", "w-1", 1)))).status).toBe(400);
  const hostile = await push([{ ...mv("p-1", "w-1", 1), payload: { ...mv("p-1", "w-1", 1).payload, warehouseId: { $ne: null } } }]);
  expect(hostile.status).toBe(400);
  expect(JSON.stringify(await hostile.json())).not.toMatch(/mongo|\$ne|stack/i);
  expect((await push([mv("p-1", "w-1", 1)], { role: "owner" })).status).toBe(400); // unknown top-level key
  expect((await (await PUSH()).POST(req("POST", "/api/sync/push", "x".repeat(2_000_000)))).status).toBe(413);
  expect((await (await PUSH()).POST(req("POST", "/api/sync/push", "{nope"))).status).toBe(400);
});

run("a salesman's push cannot do owner work, even in a batch with a legal sale", async () => {
  await push([mv("p-1", "w-1", 5)]);
  await signInAs(clerk);
  const sale = { kind: "bill", transactionId: id(), clientCreatedAt: 1, payload: { id: id(), kind: "sale", billNo: "S-1", warehouseId: "w-1", lines: [{ productId: "p-1", name: "x", sku: "x", quantity: 1, unitPrice: 1 }] } };
  const { results } = await (await push([mv("p-1", "w-1", 100), sale])).json();
  expect(results.map((r: { status: string }) => r.status)).toEqual(["rejected", "accepted"]);
});

run("pull: an owner gets everything, a salesman gets no cost, no other warehouse, no users, no movements", async () => {
  await push([mv("p-1", "w-1", 5), mv("p-1", "w-2", 7)]);
  const o = await (await pull()).json();
  expect(o.products[0].purchasePrice).toBe(5);
  expect(o.warehouses).toHaveLength(2);
  expect(o.stock).toHaveLength(2);
  expect(o.movements).toHaveLength(2);
  expect(o.users.length).toBeGreaterThanOrEqual(2);
  expect([...o.userIds].sort()).toEqual([owner, clerk].sort()); // the full list, so a device can forget people who are gone
  expect(JSON.stringify(o)).not.toMatch(/passwordHash|trustedDevices/);

  await signInAs(clerk);
  const text = await (await pull()).text();
  const c = JSON.parse(text);
  expect(text).not.toContain("purchasePrice");
  expect(c.warehouses.map((w: { id: string }) => w.id)).toEqual(["w-1"]);
  expect(c.stock.map((s: { warehouseId: string }) => s.warehouseId)).toEqual(["w-1"]);
  expect(c.movements).toEqual([]);
  expect(c.transfers).toEqual([]);
  expect(c.users.map((u: { id: string }) => u.id)).toEqual([clerk]);
  expect(c.userIds).toEqual([clerk]);
  expect(text).not.toMatch(/passwordHash|trustedDevices/);
});

run("pull: a salesman gets only dispatched or received transfers headed to their warehouse, never drafts or other warehouses", async () => {
  const m = await M();
  const { nextSeq } = await import("../ledger-base");
  const t = async (_id: string, sourceId: string, destinationId: string, status: string) =>
    m.TransferModel.create({ _id, number: _id, sourceId, destinationId, lines: [{ productId: "p-1", name: "Lamp", sku: "L1", quantity: 2 }], status, createdBy: owner, seq: await nextSeq(null) });
  await t("t-draft", "w-2", "w-1", "draft");
  await t("t-coming", "w-2", "w-1", "dispatched");
  await t("t-done", "w-2", "w-1", "received");
  await t("t-cancelled", "w-2", "w-1", "cancelled");
  await t("t-away", "w-1", "w-2", "dispatched");
  await signInAs(clerk); // works at w-1
  const c = await (await pull()).json();
  expect(c.transfers.map((x: { id: string }) => x.id).sort()).toEqual(["t-coming", "t-done"]);
  expect(JSON.stringify(c.transfers)).not.toMatch(/purchasePrice|createdBy/);
});

run("pull is incremental: a second pull from the returned cursor is empty until something changes", async () => {
  await push([mv("p-1", "w-1", 5)]);
  const first = await (await pull()).json();
  expect(first.hasMore).toBe(false);
  const again = await (await pull(first.cursor)).json();
  expect(again.stock).toEqual([]);
  await push([mv("p-1", "w-1", 1)]);
  const next = await (await pull(first.cursor)).json();
  expect(next.stock[0].quantity).toBe(6);
});

run("pull pages never skip a row, even when two collections fill their page at different points", async () => {
  const { pull: pullPage } = await import("./sync");
  const m = await M();
  await m.ProductModel.deleteMany({});
  await m.ProductModel.create(Array.from({ length: 7 }, (_, i) => ({ _id: `p-${i}`, name: `P${i}`, sku: `S${i}`, purchasePrice: 1, sellingPrice: 2, seq: 10 + i * 3 })));
  await m.WarehouseModel.create(Array.from({ length: 4 }, (_, i) => ({ _id: `wx-${i}`, name: `W${i}`, code: `X${i}`, seq: 11 + i * 5 })));
  const me = { id: owner, name: "o", email: "o@example.com", role: "owner" as const, warehouseIds: [] };
  const seenP = new Set<string>(), seenW = new Set<string>();
  let cursor = 0, pages = 0;
  for (;;) {
    const r = await pullPage(me, cursor, 2);
    r.products.forEach((p) => seenP.add(p.id));
    r.warehouses.forEach((w) => seenW.add(w.id));
    expect(r.cursor).toBeGreaterThanOrEqual(cursor);
    cursor = r.cursor;
    if (++pages > 50) throw new Error("pull never finishes");
    if (!r.hasMore) break;
  }
  expect([...seenP].sort()).toEqual(Array.from({ length: 7 }, (_, i) => `p-${i}`));
  expect([...seenW]).toEqual(expect.arrayContaining(["w-1", "w-2", "wx-0", "wx-1", "wx-2", "wx-3"]));
});

run("pull rejects a bad cursor with 400", async () => {
  for (const c of ["abc", "-1", "1.5", "99999999999999999999"]) expect((await pull(c)).status).toBe(400);
});

run("movements: owner only, newest first, capped at 100 and paged with before", async () => {
  await push(Array.from({ length: 3 }, () => mv("p-1", "w-1", 1)));
  const page = await (await (await MOVES()).GET(req("GET", "/api/inventory/movements?limit=2"))).json();
  expect(page.movements).toHaveLength(2);
  const rest = await (await (await MOVES()).GET(req("GET", `/api/inventory/movements?before=${page.next}`))).json();
  expect(rest.movements).toHaveLength(1);
  expect((await (await MOVES()).GET(req("GET", "/api/inventory/movements?limit=5000"))).status).toBe(400);
});

run("rows written before sync existed (no seq) still reach a first pull, once", async () => {
  const db = mongoose.connection.db!;
  await db.collection("warehouses").insertOne({ _id: "w-old" as never, name: "Old", code: "OLD", active: true });
  await db.collection("products").insertOne({ _id: "p-old" as never, name: "Old lamp", sku: "OLD1", purchasePrice: 1, sellingPrice: 2, active: true });
  const first = await (await pull(0)).json();
  expect(first.warehouses.map((w: { id: string }) => w.id)).toContain("w-old");
  expect(first.products.map((p: { id: string }) => p.id)).toContain("p-old");
  const again = await (await pull(first.cursor)).json();
  expect(again.warehouses).toHaveLength(0);
  expect(again.products).toHaveLength(0);
  // a second first-pull (another device) sees them once more and does not re-stamp them
  const other = await (await pull(0)).json();
  expect(other.cursor).toBe(first.cursor);
});
