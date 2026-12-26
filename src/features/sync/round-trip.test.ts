// The real sync engine against the real route handlers on northstock_test: bugs that only show between a device and the server.
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db/local-db";
import { recordBill } from "@/db/repositories/bills";
import { saveProduct } from "@/db/repositories/products";
import { adoptAccount } from "@/db/repositories/users";
import { makeUser, req, resetDb, signInAs } from "@/server/test-session";
import { discardFailed, pullChanges, pushOutbox, retryFailed } from "./engine";

vi.mock("next/headers", async () => (await import("@/server/test-session")).headersMock);
vi.mock("@/server/mongo", async () => (await import("@/server/test-session")).mongoMock);

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
const run = process.env.MONGODB_URI ? test : test.skip;
const M = () => import("@/server/models");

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

let owner = "", clerk = "";
/** Runs once while a request is in flight: the server has answered, the device has not seen the answer yet. */
let inFlight: { on: "push" | "pull"; run: () => Promise<unknown> } | undefined;
beforeEach(async () => {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const r = req(init?.method ?? "GET", url, init?.body ? String(init.body) : undefined);
    const on = url.includes("/push") ? "push" : "pull";
    const res = on === "push" ? await (await import("@/app/api/sync/push/route")).POST(r) : await (await import("@/app/api/sync/pull/route")).GET(r);
    if (inFlight?.on === on) { const { run: during } = inFlight; inFlight = undefined; await during(); }
    return res;
  });
  inFlight = undefined;
  for (const t of db.tables) await t.clear();
  if (!process.env.MONGODB_URI) return;
  await resetDb();
  owner = await makeUser("owner");
  clerk = await makeUser("warehouse", ["w-1"]);
  const m = await M();
  await m.WarehouseModel.create([{ _id: "w-1", name: "Main", code: "WH1", seq: 1 }, { _id: "w-2", name: "Second", code: "WH2", seq: 2 }]);
  await m.ProductModel.create({ _id: "p-1", name: "Lamp", sku: "L1", barcode: "111", category: "c", purchasePrice: 5, sellingPrice: 10, seq: 3 });
  await m.StockModel.create([{ productId: "p-1", warehouseId: "w-1", quantity: 20, seq: 4 }, { productId: "p-1", warehouseId: "w-2", quantity: 8, seq: 5 }]);
  await m.BillModel.create({ _id: "old-w2", kind: "sale", billNo: "S-WH2-0001", warehouseId: "w-2", lines: [{ productId: "p-1", quantity: 1, unitPrice: 10 }], total: 10, createdBy: owner, clientCreatedAt: 1, seq: 6 });
  await m.BillModel.create({ _id: "mine-w2", kind: "sale", billNo: "S-WH2-0002", warehouseId: "w-2", lines: [{ productId: "p-1", quantity: 1, unitPrice: 10 }], total: 10, createdBy: clerk, clientCreatedAt: 1, seq: 6 });
  await m.CounterModel.create({ _id: "seq", n: 10 });
});

const me = async (id: string) => {
  const u = (await (await M()).UserModel.findById(id).lean())!;
  return { id: u._id, name: u.name, email: u.email, role: u.role as "owner" | "warehouse", warehouseIds: u.warehouseIds };
};
/** What a sign-in does on this device, then a pull. The device keeps whatever it already had. */
async function signInAndSync(id: string) {
  await signInAs(id);
  await adoptAccount(await me(id));
  await pullChanges();
}
/** As if far more than the pull overlap has happened since the rows above, so only a real refresh brings them again. */
async function muchLater() {
  const m = await M();
  await m.CounterModel.updateOne({ _id: "seq" }, { n: 500 });
  await m.WarehouseModel.updateOne({ _id: "w-1" }, { seq: 500 });
  await pullChanges();
}
async function changeAccess(by: string, id: string, patch: { role?: "owner" | "warehouse"; warehouseIds?: string[] }) {
  const { updateUser } = await import("@/server/services/users");
  await updateUser(await me(by), id, patch);
}
const serverProduct = async () => (await (await M()).ProductModel.findById("p-1").lean())!;
const lamp = { name: "Lamp", sku: "L1", barcode: "111", category: "c", purchasePrice: 5, sellingPrice: 10, reorderLevel: 0, active: true };
const failures = async () => (await db.outbox.where("state").equals("failed").toArray()).map((i) => i.lastError);

run("an offline rename does not undo a price changed on the server meanwhile", async () => {
  await signInAndSync(owner);
  await saveProduct({ ...lamp, name: "Desk lamp" }, "p-1");
  await (await M()).ProductModel.updateOne({ _id: "p-1" }, { sellingPrice: 15, seq: 11 });
  await pushOutbox();
  await pullChanges();
  expect(await failures()).toEqual([]);
  expect(await serverProduct()).toMatchObject({ name: "Desk lamp", sellingPrice: 15, barcode: "111" });
  expect(await db.products.get("p-1")).toMatchObject({ name: "Desk lamp", sellingPrice: 15 });
});

run("removing a barcode offline removes it on the server", async () => {
  await signInAndSync(owner);
  await saveProduct({ ...lamp, barcode: undefined }, "p-1");
  await pushOutbox();
  expect(await failures()).toEqual([]);
  expect((await serverProduct()).barcode).toBeUndefined();
});

run("a new warehouse assignment brings that warehouse's older rows to the device", async () => {
  await signInAndSync(clerk);
  await muchLater();
  await changeAccess(owner, clerk, { warehouseIds: ["w-1", "w-2"] });
  await signInAndSync(clerk);
  expect(await db.warehouses.get("w-2")).toBeDefined();
  expect((await db.stock.get(["p-1", "w-2"]))?.quantity).toBe(8);
  expect(await db.bills.get("mine-w2")).toBeDefined();
  expect(await db.bills.get("old-w2")).toBeUndefined(); // someone else's sale stays off a salesman's device
});

run("a promoted salesman gets the cost prices, and renaming a product keeps the server's cost", async () => {
  await signInAndSync(clerk);
  await muchLater();
  await changeAccess(owner, clerk, { role: "owner" });
  await signInAndSync(clerk);
  expect((await db.products.get("p-1"))?.purchasePrice).toBe(5);
  await saveProduct({ ...lamp, name: "Desk lamp" }, "p-1");
  await pushOutbox();
  expect((await serverProduct()).purchasePrice).toBe(5);
});

run("a demoted admin loses what a salesman may not see, and an unsent sale survives and is sent", async () => {
  const second = await makeUser("owner");
  await signInAndSync(owner);
  await muchLater();
  const sale = await recordBill({ kind: "sale", warehouse: { id: "w-1", code: "WH1" }, userId: owner, lines: [{ productId: "p-1", quantity: 2 }] });
  await changeAccess(second, owner, { role: "warehouse", warehouseIds: ["w-1"] });
  await signInAs(owner);
  await adoptAccount(await me(owner));

  expect((await db.products.get("p-1"))?.purchasePrice).toBe(0);
  expect(await db.bills.get("old-w2")).toBeUndefined();
  expect(await db.stock.get(["p-1", "w-2"])).toBeUndefined();
  expect(await db.warehouses.get("w-2")).toBeUndefined();
  expect(await db.bills.get(sale.id)).toMatchObject({ total: 20, sync: "pending" });
  expect(await db.movements.get(`${sale.id}:0`)).toBeDefined();
  expect((await db.stock.get(["p-1", "w-1"]))?.quantity).toBe(18);
  expect(await db.outbox.count()).toBe(1);

  await pushOutbox();
  await pullChanges();
  expect(await failures()).toEqual([]);
  expect((await (await M()).BillModel.findById(sale.id).lean())?.total).toBe(20);
  expect((await db.stock.get(["p-1", "w-1"]))?.quantity).toBe(18);
});

run("editing a new product the server refused sends the whole product again", async () => {
  await signInAndSync(owner);
  const made = await saveProduct({ ...lamp, name: "n".repeat(121), sku: "NEW", barcode: undefined });
  await pushOutbox();
  expect(await failures()).toHaveLength(1);
  await saveProduct({ ...lamp, name: "Short", sku: "NEW", barcode: undefined }, made.id);
  await pushOutbox();
  expect((await (await M()).ProductModel.findById(made.id).lean())?.name).toBe("Short");
});

run("fixing a new product before its first sync still creates it", async () => {
  await signInAndSync(owner);
  const made = await saveProduct({ ...lamp, name: "n".repeat(121), sku: "NEW2", barcode: undefined });
  await saveProduct({ ...lamp, name: "Short", sku: "NEW2", barcode: undefined }, made.id);
  await pushOutbox();
  expect((await (await M()).ProductModel.findById(made.id).lean())?.name).toBe("Short");
  expect(await db.outbox.count()).toBe(0); // the refused first try is replaced, not left stuck
});

// Rows placed so that the pull in flight carries them, and a later pull would not ask for them again.
async function spreadSeqs() {
  const m = await M();
  await m.ProductModel.updateOne({ _id: "p-1" }, { seq: 600 });
  await m.StockModel.updateOne({ productId: "p-1", warehouseId: "w-2" }, { seq: 650 });
  await m.WarehouseModel.updateOne({ _id: "w-1" }, { seq: 700 });
  await m.CounterModel.updateOne({ _id: "seq" }, { n: 800 });
}
const reAdopt = async (id: string) => { await signInAs(id); await adoptAccount(await me(id)); };

run("a pull in flight during a promotion does not put the old cursor or a zero cost back", async () => {
  await signInAndSync(clerk);
  await muchLater();
  await spreadSeqs();
  inFlight = { on: "pull", run: async () => { await changeAccess(owner, clerk, { role: "owner" }); await reAdopt(clerk); } };
  await pullChanges();
  await pullChanges();
  expect((await db.products.get("p-1"))?.purchasePrice).toBe(5);
  expect(await db.bills.get("old-w2")).toBeDefined();
});

run("a pull in flight during a demotion does not bring cost prices or other warehouses back", async () => {
  const second = await makeUser("owner");
  await signInAndSync(owner);
  await muchLater();
  await spreadSeqs();
  inFlight = { on: "pull", run: async () => { await changeAccess(second, owner, { role: "warehouse", warehouseIds: ["w-1"] }); await reAdopt(owner); } };
  await pullChanges();
  expect((await db.products.get("p-1"))?.purchasePrice).toBe(0);
  expect(await db.stock.get(["p-1", "w-2"])).toBeUndefined();
});

/** A product with no stock or history, plus a SKU taken on the server that this device has not heard of. */
async function bareProductAndTakenSku() {
  const m = await M();
  await m.ProductModel.create({ _id: "p-2", name: "Bulb", sku: "B1", category: "c", purchasePrice: 2, sellingPrice: 4, seq: 7 });
  await signInAndSync(owner);
  await muchLater();
  await m.ProductModel.create({ _id: "p-t", name: "Other", sku: "TAKEN", category: "c", purchasePrice: 1, sellingPrice: 2, seq: 501 });
}
const bulb = { name: "Bulb", sku: "B1", barcode: undefined, category: "c", purchasePrice: 2, sellingPrice: 4, reorderLevel: 0, active: true };
const queuedProducts = async () => (await db.outbox.toArray()).flatMap((i) => (i.kind === "product" ? [i] : []));

run("discarding a refused edit keeps the product and brings the server's values back", async () => {
  await bareProductAndTakenSku();
  await saveProduct({ ...bulb, sku: "TAKEN" }, "p-2");
  await pushOutbox();
  await discardFailed((await queuedProducts())[0].transactionId);
  expect(await db.products.get("p-2")).toBeDefined();
  await pullChanges();
  expect(await db.products.get("p-2")).toMatchObject({ sku: "B1" });
  expect(await db.outbox.count()).toBe(0);
});

run("discarding a refused new product still removes it", async () => {
  await signInAndSync(owner);
  const made = await saveProduct({ ...bulb, name: "n".repeat(121), sku: "LONG" });
  await pushOutbox();
  await discardFailed((await queuedProducts())[0].transactionId);
  expect(await db.products.get(made.id)).toBeUndefined();
});

run("an edit saved while an earlier one is sending absorbs it when the earlier one is refused", async () => {
  await bareProductAndTakenSku();
  await saveProduct({ ...bulb, sku: "TAKEN" }, "p-2");
  inFlight = { on: "push", run: () => saveProduct({ ...bulb, sku: "TAKEN", name: "LED bulb" }, "p-2") };
  await pushOutbox();
  const left = await queuedProducts();
  expect(left).toHaveLength(1);
  expect(left[0].state).toBe("failed");
  expect(left[0].changed?.sort()).toEqual(["name", "sku"]);

  await saveProduct({ ...bulb, sku: "B9", name: "LED bulb" }, "p-2");
  await pushOutbox();
  expect(await db.outbox.count()).toBe(0);
  expect(await (await M()).ProductModel.findById("p-2").lean()).toMatchObject({ sku: "B9", name: "LED bulb" });
});

run("an edit saved while a new product is sending becomes a normal edit once the product is accepted", async () => {
  await bareProductAndTakenSku();
  const made = await saveProduct({ ...bulb, sku: "NEW3" });
  inFlight = { on: "push", run: () => saveProduct({ ...bulb, sku: "TAKEN" }, made.id) };
  await pushOutbox();
  const [left] = await queuedProducts();
  expect(left.changed).toEqual(["sku"]);
  await discardFailed(left.transactionId);
  await pullChanges();
  expect(await db.products.get(made.id)).toMatchObject({ sku: "NEW3" });
});

run("a pull updates the fields an unsent edit did not touch", async () => {
  await signInAndSync(owner);
  await saveProduct({ ...lamp, name: "Desk lamp" }, "p-1");
  await (await M()).ProductModel.updateOne({ _id: "p-1" }, { sellingPrice: 15, seq: 11 });
  await pullChanges();
  expect(await db.products.get("p-1")).toMatchObject({ name: "Desk lamp", sellingPrice: 15 });
  await pushOutbox();
  expect(await serverProduct()).toMatchObject({ name: "Desk lamp", sellingPrice: 15 });
});

run("a refused edit does not keep the cost price at 0 after a demotion and promotion", async () => {
  const second = await makeUser("owner");
  await signInAndSync(owner);
  await (await M()).ProductModel.create({ _id: "p-t", name: "Other", sku: "TAKEN", category: "c", purchasePrice: 1, sellingPrice: 2, seq: 11 });
  await saveProduct({ ...lamp, sku: "TAKEN" }, "p-1");
  await pushOutbox();
  await changeAccess(second, owner, { role: "warehouse", warehouseIds: ["w-1"] });
  await signInAndSync(owner);
  await changeAccess(second, owner, { role: "owner" });
  await signInAndSync(owner);
  expect(await db.products.get("p-1")).toMatchObject({ purchasePrice: 5, sku: "TAKEN" }); // the unsent edit is still there
});

/** Demoted (the queued change is refused), then promoted again. */
async function outAndBack(by: string) {
  await changeAccess(by, owner, { role: "warehouse", warehouseIds: ["w-1"] });
  await signInAndSync(owner);
  await pushOutbox();
  await changeAccess(by, owner, { role: "owner" });
  await signInAndSync(owner);
}

run("an unsent cost edit keeps its value through a demotion and promotion", async () => {
  const second = await makeUser("owner");
  await signInAndSync(owner);
  await saveProduct({ ...lamp, purchasePrice: 6 }, "p-1");
  await outAndBack(second);
  expect((await db.products.get("p-1"))?.purchasePrice).toBe(6);
  await saveProduct({ ...lamp, purchasePrice: 6, name: "Desk lamp" }, "p-1");
  await pushOutbox();
  expect(await serverProduct()).toMatchObject({ name: "Desk lamp", purchasePrice: 6 });
});

run("an unsent new product keeps its cost through a demotion and promotion", async () => {
  const second = await makeUser("owner");
  await signInAndSync(owner);
  const made = await saveProduct({ ...bulb, sku: "NEW4" });
  await outAndBack(second);
  await saveProduct({ ...bulb, sku: "NEW4", purchasePrice: (await db.products.get(made.id))!.purchasePrice, name: "LED bulb" }, made.id);
  await pushOutbox();
  expect(await (await M()).ProductModel.findById(made.id).lean()).toMatchObject({ name: "LED bulb", purchasePrice: 2 });
});

/** Two offline edits: the first is refused (taken SKU) and renames too, the second fixes only the SKU. */
async function badThenFixed() {
  await bareProductAndTakenSku();
  await saveProduct({ ...bulb, sku: "TAKEN", name: "LED bulb" }, "p-2");
  await saveProduct({ ...bulb, sku: "B9", name: "LED bulb" }, "p-2");
}
const serverBulb = async () => (await M()).ProductModel.findById("p-2").lean();

run("a bad edit and its fix pushed together leave nothing failed and lose no field", async () => {
  await badThenFixed();
  await pushOutbox();
  expect(await db.outbox.count()).toBe(0);
  expect(await serverBulb()).toMatchObject({ sku: "B9", name: "LED bulb" });
});

run("Retry after a bad edit and its fix never brings the old SKU back", async () => {
  await badThenFixed();
  await pushOutbox();
  await (await M()).ProductModel.updateOne({ _id: "p-t" }, { sku: "FREE" }); // or the refusal would hide it
  await retryFailed();
  await pushOutbox();
  expect(await serverBulb()).toMatchObject({ sku: "B9" });
});

run("an older edit waiting to retry is not overtaken by a newer one", async () => {
  await signInAndSync(owner);
  await saveProduct({ ...lamp, sellingPrice: 11 }, "p-1");
  const [older] = await queuedProducts();
  await db.outbox.update(older.transactionId, { attempts: 1, nextAttemptAt: Date.now() + 60_000 });
  await saveProduct({ ...lamp, sellingPrice: 12 }, "p-1");
  await pushOutbox();
  await db.outbox.where("state").equals("pending").modify({ nextAttemptAt: 0 });
  await pushOutbox();
  expect(await serverProduct()).toMatchObject({ sellingPrice: 12 });
  expect(await db.outbox.count()).toBe(0);
});

run("an edit is not sent while another tab is still sending an earlier one for that product", async () => {
  await signInAndSync(owner);
  await saveProduct({ ...lamp, sellingPrice: 11 }, "p-1");
  await db.outbox.toCollection().modify({ state: "syncing" });
  await saveProduct({ ...lamp, sellingPrice: 12 }, "p-1");
  await pushOutbox();
  expect(await serverProduct()).toMatchObject({ sellingPrice: 10 });
  expect(await db.outbox.count()).toBe(2);
});

run("a refused edit folds into the newest waiting edit, whatever their ids", async () => {
  await bareProductAndTakenSku();
  await saveProduct({ ...bulb, sku: "TAKEN" }, "p-2");
  const low = "00000000-0000-4000-8000-000000000001", high = "ffffffff-ffff-4fff-8fff-ffffffffffff";
  inFlight = { on: "push", run: async () => {
    const first = new Set((await queuedProducts()).map((i) => i.transactionId));
    for (const [transactionId, patch] of [[low, {}], [high, { sellingPrice: 6 }]] as const) {
      await saveProduct({ ...bulb, sku: "TAKEN", name: "LED", ...patch }, "p-2");
      const added = (await queuedProducts()).find((i) => !first.has(i.transactionId) && i.transactionId !== low)!;
      await db.outbox.delete(added.transactionId);
      await db.outbox.add({ ...added, transactionId, nextAttemptAt: Date.now() + 60_000 });
    }
  } };
  await pushOutbox();
  const byId = new Map((await queuedProducts()).map((i) => [i.transactionId, i.changed?.slice().sort()]));
  expect([...byId.keys()].sort()).toEqual([low, high]);
  expect(byId.get(high)).toEqual(["sellingPrice", "sku"]);
  expect(byId.get(low)).toEqual(["name"]);
});
