import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/local-db";
import { recordBill } from "@/db/repositories/bills";
import { recordMovement } from "@/db/repositories/movements";
import { saveProduct } from "@/db/repositories/products";
import { recordReturn } from "@/db/repositories/returns";
import { createTransfer, receiveTransfer } from "@/db/repositories/transfers";
import { saveWarehouse } from "@/db/repositories/warehouses";
import { commandSchema } from "@/lib/validation/sync";
import { discardFailed, pullChanges, pushOutbox, recoverInterrupted, retryFailed, syncNow, toCommand } from "./engine";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let calls: { url: string; body?: any }[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const serve = (fn: (url: string, body: any) => Response | Promise<Response>) => {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, body });
    return fn(url, body);
  }));
};
const emptyPull = (over: Record<string, unknown> = {}) => ({ cursor: 0, hasMore: false, products: [], warehouses: [], stock: [], movements: [], bills: [], returns: [], transfers: [], users: [], ...over });
const acceptAll = (url: string, body: { items: { transactionId: string }[] }) =>
  url.includes("/push") ? json({ results: body.items.map((i) => ({ transactionId: i.transactionId, status: "accepted" })) }) : json(emptyPull());
const pushes = () => calls.filter((c) => c.url.includes("/push"));

const wh = { id: "w1", code: "WH1" };
const product = (id: string, over = {}) => ({ id, name: `P ${id}`, sku: id, category: "c", purchasePrice: 1, sellingPrice: 10, reorderLevel: 0, active: true, updatedAt: 0, ...over });

beforeEach(async () => {
  for (const t of db.tables) await t.clear();
  await db.products.bulkAdd([product("a")]);
  await db.warehouses.bulkAdd([{ id: "w1", name: "Main", code: "WH1", active: true }, { id: "w2", name: "Second", code: "WH2", active: true }]);
  await db.stock.put({ productId: "a", warehouseId: "w1", quantity: 10 });
  vi.unstubAllGlobals();
});

describe("what the app queues", () => {
  it("every kind becomes a command the server's strict schema accepts, with no image, total or user fields", async () => {
    await saveWarehouse({ name: "Third", code: "WH3" });
    await saveProduct({ name: "Lamp", sku: "Z1", barcode: undefined, category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 1, active: true }, undefined, new Blob(["img"]));
    await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 3, userId: "u" });
    const sale = await recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 2 }] });
    await recordBill({ kind: "purchase", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 2 }] });
    await recordReturn({ bill: sale, lines: [{ productId: "a", quantity: 1 }], reason: "other", restock: true, userId: "u" });
    const t = await createTransfer({ source: wh, destinationId: "w2", lines: [{ productId: "a", quantity: 2 }], userId: "u", dispatch: true });
    await receiveTransfer(t.id, "u");
    const items = await db.outbox.toArray();
    expect(new Set(items.map((i) => i.kind))).toEqual(new Set(["warehouse", "product", "movement", "bill", "return", "transfer"]));
    for (const item of items) {
      const cmd = toCommand(item);
      expect(() => commandSchema.parse(cmd), item.kind).not.toThrow();
      expect(JSON.stringify(cmd)).not.toMatch(/image|"total"|createdBy|"sync"/);
    }
  });

  it("local movement ids equal the ids the server derives, so history is never doubled", async () => {
    const sale = await recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 2 }] });
    const ret = await recordReturn({ bill: sale, lines: [{ productId: "a", quantity: 1 }], reason: "other", restock: true, userId: "u" });
    const t = await createTransfer({ source: wh, destinationId: "w2", lines: [{ productId: "a", quantity: 2 }], userId: "u", dispatch: true });
    await receiveTransfer(t.id, "u");
    const ids = (await db.movements.toArray()).map((m) => m.transactionId).sort();
    expect(ids).toEqual([`${sale.id}:0`, `${ret.id}:0`, `${t.id}:d:0`, `${t.id}:r:0`].sort());
  });

  it("legacy user changes are dropped, not sent", async () => {
    await db.outbox.add({ transactionId: "u1", kind: "user", payload: { id: "x", name: "x", username: "x", role: "owner", warehouseIds: [], active: true, createdAt: 1 }, state: "pending", attempts: 0, nextAttemptAt: 0, createdAt: 1 });
    serve(acceptAll);
    await pushOutbox();
    expect(calls).toHaveLength(0);
    expect(await db.outbox.count()).toBe(0);
  });
});

describe("push", () => {
  it("an accepted bill leaves the outbox and the bill and its movements become synced", async () => {
    const sale = await recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 2 }] });
    serve(acceptAll);
    expect(await pushOutbox()).toBe("ok");
    expect(await db.outbox.count()).toBe(0);
    expect((await db.bills.get(sale.id))?.sync).toBe("synced");
    expect((await db.movements.toArray()).every((m) => m.sync === "synced")).toBe(true);
    expect(pushes()[0].body.deviceId).toMatch(/.+/);
  });

  it("a rejected item stays failed with the reason and is not sent again", async () => {
    const sale = await recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 2 }] });
    serve((_u, body) => json({ results: body.items.map((i: { transactionId: string }) => ({ transactionId: i.transactionId, status: "rejected", reason: "Only 1 in stock in this warehouse." })) }));
    await pushOutbox();
    const item = (await db.outbox.toArray())[0];
    expect(item).toMatchObject({ state: "failed", lastError: "Only 1 in stock in this warehouse." });
    expect((await db.bills.get(sale.id))?.sync).toBe("failed");
    await pushOutbox();
    expect(pushes()).toHaveLength(1);
  });

  it("a network error keeps the item, backs off, and does not retry immediately", async () => {
    await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 1, userId: "u" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await pushOutbox()).toBe("offline");
    const item = (await db.outbox.toArray())[0];
    expect(item).toMatchObject({ state: "pending", attempts: 1 });
    expect(item.nextAttemptAt).toBeGreaterThan(Date.now());
    serve(acceptAll);
    await pushOutbox();
    expect(calls).toHaveLength(0);
  });

  it.each([500, 503, 429])("a %i answer is treated as temporary", async (status) => {
    await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 1, userId: "u" });
    serve(() => json({ error: "x" }, status));
    expect(await pushOutbox()).toBe("offline");
    expect((await db.outbox.toArray())[0]).toMatchObject({ state: "pending", attempts: 1 });
  });

  it("a 401 stops syncing and loses nothing", async () => {
    await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 1, userId: "u" });
    serve(() => json({ error: "Sign in required." }, 401));
    expect(await pushOutbox()).toBe("signed-out");
    expect((await db.outbox.toArray())[0]).toMatchObject({ state: "pending", attempts: 0 });
  });

  it("when the server refuses a whole batch as invalid, the good items still go through one by one", async () => {
    await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 1, userId: "u" });
    const bad = await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 2, userId: "u" });
    serve((_u, body) => (body.items.length > 1 || body.items[0].transactionId === bad.transactionId ? json({ error: "Check the form" }, 400) : acceptAll("/push", body)));
    await pushOutbox();
    const left = await db.outbox.toArray();
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ transactionId: bad.transactionId, state: "failed" });
  });

  it("items interrupted mid-send are put back to pending at startup", async () => {
    await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 1, userId: "u" });
    await db.outbox.toCollection().modify({ state: "syncing" });
    await recoverInterrupted();
    expect((await db.outbox.toArray())[0].state).toBe("pending");
  });

  it("manual retry sends a failed item again", async () => {
    const sale = await recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 2 }] });
    serve((_u, body) => json({ results: body.items.map((i: { transactionId: string }) => ({ transactionId: i.transactionId, status: "rejected", reason: "no" })) }));
    await pushOutbox();
    await retryFailed();
    expect((await db.outbox.toArray())[0]).toMatchObject({ state: "pending", attempts: 0 });
    expect((await db.bills.get(sale.id))?.sync).toBe("pending");
  });

  it("two syncNow calls at once send a single push", async () => {
    await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 1, userId: "u" });
    serve(async (u, b) => { await new Promise((r) => setTimeout(r, 30)); return acceptAll(u, b); });
    await Promise.all([syncNow(), syncNow()]);
    expect(pushes()).toHaveLength(1);
  });
});

describe("pull", () => {
  const srvProduct = (id: string, over = {}) => ({ id, name: `S ${id}`, sku: `sku-${id}`, category: "c", sellingPrice: 7, reorderLevel: 0, active: true, seq: 5, ...over });

  it("stores products (cost 0 when the server withholds it), warehouses and the cursor, and asks again from 50 earlier", async () => {
    serve(() => json(emptyPull({ cursor: 120, products: [srvProduct("n1")], warehouses: [{ id: "w9", name: "New", code: "WH9", active: true, seq: 6 }] })));
    expect(await pullChanges()).toBe("ok");
    expect(await db.products.get("n1")).toMatchObject({ name: "S n1", purchasePrice: 0, sellingPrice: 7 });
    expect((await db.warehouses.get("w9"))?.code).toBe("WH9");
    expect((await db.meta.get("cursor"))?.value).toBe(120);
    await pullChanges();
    expect(calls[1].url).toContain("cursor=70");
  });

  it("stores a person's job title and who invited them, and forgets people the server no longer lists", async () => {
    await db.users.bulkPut([
      { id: "gone", name: "Gone", username: "gone@example.com", email: "gone@example.com", role: "warehouse", warehouseIds: ["w1"], active: true, createdAt: 1 },
      { id: "u1", name: "Sam", username: "sam@example.com", email: "sam@example.com", role: "warehouse", warehouseIds: ["w1"], active: true, createdAt: 1 },
    ]);
    serve(() => json(emptyPull({ userIds: ["u1"], users: [{ id: "u1", name: "Sam", email: "sam@example.com", role: "warehouse", warehouseIds: ["w1"], active: true, seq: 3, jobTitle: "Counter staff", invitedByName: "Mashail", joinedAt: 1700000000000 }] })));
    await pullChanges();
    expect(await db.users.get("u1")).toMatchObject({ jobTitle: "Counter staff", invitedByName: "Mashail", joinedAt: 1700000000000 });
    expect(await db.users.get("gone")).toBeUndefined();
  });

  it("follows hasMore until the server is done", async () => {
    let n = 0;
    serve(() => json(++n === 1 ? emptyPull({ cursor: 10, hasMore: true, products: [srvProduct("n1")] }) : emptyPull({ cursor: 20, products: [srvProduct("n2")] })));
    await pullChanges();
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toContain("cursor=10"); // exact cursor on later pages, the 50-row overlap only on the first request
    expect(await db.products.count()).toBe(3);
  });

  it("keeps the local photo of a product the server updates", async () => {
    const image = new Blob(["img"]);
    await db.products.put(product("a", { image }));
    serve(() => json(emptyPull({ cursor: 9, products: [srvProduct("a", { name: "Renamed", sku: "a" })] })));
    await pullChanges();
    const p = await db.products.get("a");
    expect(p?.name).toBe("Renamed");
    expect(p?.image).toBeDefined();
  });

  it("does not overwrite a product with an unsent local change", async () => {
    await saveProduct({ name: "Mine", sku: "a", barcode: undefined, category: "c", purchasePrice: 1, sellingPrice: 99, reorderLevel: 0, active: true }, "a");
    serve(() => json(emptyPull({ cursor: 9, products: [srvProduct("a", { sku: "a", name: "Theirs" })] })));
    await pullChanges();
    expect((await db.products.get("a"))?.name).toBe("Mine");
  });

  it("a stale local row that owns the same SKU gives way to the server's product", async () => {
    await db.products.put(product("old", { sku: "sku-n1" }));
    serve(() => json(emptyPull({ cursor: 9, products: [srvProduct("n1")] })));
    await pullChanges();
    expect(await db.products.get("old")).toBeUndefined();
    expect((await db.products.get("n1"))?.sku).toBe("sku-n1");
  });

  it("never overwrites a pending local bill, but refreshes a synced one", async () => {
    const mine = await recordBill({ kind: "sale", warehouse: wh, userId: "u", lines: [{ productId: "a", quantity: 1 }] });
    const theirs = { id: "b2", kind: "sale", billNo: "S-X", warehouseId: "w1", lines: [], total: 5, createdBy: "z", clientCreatedAt: 1, seq: 7 };
    serve(() => json(emptyPull({ cursor: 9, bills: [{ ...theirs, id: mine.id, total: 1 }, theirs] })));
    await pullChanges();
    expect((await db.bills.get(mine.id))?.total).toBe(10);
    expect((await db.bills.get("b2"))).toMatchObject({ total: 5, sync: "synced" });
  });

  it("replaces the local balance with the server's, unless a change for it is still waiting to be sent", async () => {
    serve(() => json(emptyPull({ cursor: 9, stock: [{ productId: "a", warehouseId: "w1", quantity: 4, seq: 8 }, { productId: "a", warehouseId: "w2", quantity: 6, seq: 8 }] })));
    await pullChanges();
    expect((await db.stock.get(["a", "w1"]))?.quantity).toBe(4);
    await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 5, userId: "u" }); // local 9, unsent
    serve(() => json(emptyPull({ cursor: 19, stock: [{ productId: "a", warehouseId: "w1", quantity: 4, seq: 9 }, { productId: "a", warehouseId: "w2", quantity: 7, seq: 9 }] })));
    await pullChanges();
    expect((await db.stock.get(["a", "w1"]))?.quantity).toBe(9);
    expect((await db.stock.get(["a", "w2"]))?.quantity).toBe(7);
  });

  it("a 401 stops the pull", async () => {
    serve(() => json({ error: "Sign in required." }, 401));
    expect(await pullChanges()).toBe("signed-out");
  });
});

describe("discarding a refused warehouse or product", () => {
  const refuse = (reason: string) => serve((url, body) => url.includes("/push")
    ? json({ results: body.items.map((i: { transactionId: string }) => ({ transactionId: i.transactionId, status: "rejected", reason })) })
    : json(emptyPull()));

  it("removes the failed item and the local row the server never accepted", async () => {
    const w = await saveWarehouse({ name: "Ghost", code: "GHO" });
    refuse("That warehouse code is already used.");
    await pushOutbox();
    expect(await db.outbox.where("state").equals("failed").count()).toBe(1);
    const [item] = await db.outbox.toArray();
    await discardFailed(item.transactionId);
    expect(await db.outbox.count()).toBe(0);
    expect(await db.warehouses.get(w.id)).toBeUndefined();
  });

  it("removes a refused new product the same way", async () => {
    const p = await saveProduct({ name: "Ghost lamp", sku: "GH1", barcode: undefined, category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 1, active: true });
    refuse("That SKU is already used.");
    await pushOutbox();
    const [item] = await db.outbox.toArray();
    await discardFailed(item.transactionId);
    expect(await db.products.get(p.id)).toBeUndefined();
    expect(await db.outbox.count()).toBe(0);
  });

  it("refuses when the row already carries stock, and for items that are not catalogue changes", async () => {
    const w = await saveWarehouse({ name: "Busy", code: "BSY" });
    await db.stock.put({ productId: "a", warehouseId: w.id, quantity: 3 });
    refuse("nope");
    await pushOutbox();
    const [item] = await db.outbox.toArray();
    await expect(discardFailed(item.transactionId)).rejects.toThrow(/stock/i);
    expect(await db.warehouses.get(w.id)).toBeDefined();
    expect(await db.outbox.count()).toBe(1);

    await db.outbox.clear();
    await recordMovement({ productId: "a", warehouseId: "w1", type: "stock_in", quantityDelta: 1, userId: "u" });
    refuse("nope");
    await pushOutbox();
    const [mv] = await db.outbox.toArray();
    await expect(discardFailed(mv.transactionId)).rejects.toThrow(/can't be discarded/i);
  });
});

