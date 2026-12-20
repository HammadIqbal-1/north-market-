import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ctx, makeUser, req, resetDb, signInAs } from "../test-session";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
vi.mock("next/headers", async () => (await import("../test-session")).headersMock);
vi.mock("@/server/mongo", async () => (await import("../test-session")).mongoMock);

const run = process.env.MONGODB_URI ? test : test.skip;
const P = () => import("@/app/api/products/route");
const PID = () => import("@/app/api/products/[id]/route");
const W = () => import("@/app/api/warehouses/route");
const WID = () => import("@/app/api/warehouses/[id]/route");

let owner = "", clerk = "";
const product = (id: string, sku: string, extra = {}) => ({ id, name: `Lamp ${sku}`, sku, category: "Lights", purchasePrice: 5, sellingPrice: 9, reorderLevel: 2, active: true, ...extra });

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
  await signInAs(owner);
  await (await W()).POST(req("POST", "/api/warehouses", { id: "w-1", name: "Main", code: "WH1", active: true }));
  await (await W()).POST(req("POST", "/api/warehouses", { id: "w-2", name: "Second", code: "WH2", active: true }));
  await (await P()).POST(req("POST", "/api/products", product("p-1", "L1")));
});

run("no cookie and a forged cookie are 401 on every catalogue route", async () => {
  for (const who of [null, "forged:abc"] as const) {
    await signInAs(who);
    expect((await (await P()).GET(req("GET", "/api/products"))).status).toBe(401);
    expect((await (await P()).POST(req("POST", "/api/products", product("p-9", "X")))).status).toBe(401);
    expect((await (await W()).GET(req("GET", "/api/warehouses"))).status).toBe(401);
    expect((await (await PID()).PATCH(req("PATCH", "/api/products/p-1", product("p-1", "L1")), ctx({ id: "p-1" }))).status).toBe(401);
  }
});

run("salesman product list has no purchasePrice key, owner list has it", async () => {
  const asOwner = await (await (await P()).GET(req("GET", "/api/products"))).json();
  expect(asOwner.products[0].purchasePrice).toBe(5);
  await signInAs(clerk);
  const res = await (await P()).GET(req("GET", "/api/products"));
  const body = await res.json();
  expect(body.products).toHaveLength(1);
  expect("purchasePrice" in body.products[0]).toBe(false);
  expect(JSON.stringify(body)).not.toContain("purchasePrice");
});

run("salesman cannot create or edit products, warehouses", async () => {
  await signInAs(clerk);
  expect((await (await P()).POST(req("POST", "/api/products", product("p-2", "L2")))).status).toBe(403);
  expect((await (await PID()).PATCH(req("PATCH", "/api/products/p-1", product("p-1", "L1", { sellingPrice: 1 })), ctx({ id: "p-1" }))).status).toBe(403);
  expect((await (await W()).POST(req("POST", "/api/warehouses", { id: "w-3", name: "X", code: "WH3", active: true }))).status).toBe(403);
  expect((await (await WID()).PATCH(req("PATCH", "/api/warehouses/w-1", { id: "w-1", name: "X", code: "WH1", active: false }), ctx({ id: "w-1" }))).status).toBe(403);
});

run("duplicate sku is 409, and an object-valued field is 400 without Mongo text", async () => {
  expect((await (await P()).POST(req("POST", "/api/products", product("p-2", "L1")))).status).toBe(409);
  const bad = await (await P()).POST(req("POST", "/api/products", { ...product("p-3", "L3"), sku: { $ne: null } }));
  expect(bad.status).toBe(400);
  expect(JSON.stringify(await bad.json())).not.toMatch(/mongo|E11000|\$ne/i);
  expect((await (await P()).POST(req("POST", "/api/products", "{not json"))).status).toBe(400);
  expect((await (await P()).POST(req("POST", "/api/products", { ...product("p-4", "L4"), purchasePrice: -1 }))).status).toBe(400);
});

run("PATCH of an unknown product is 404 and POST of an existing id is 409", async () => {
  expect((await (await PID()).PATCH(req("PATCH", "/api/products/nope", product("nope", "N")), ctx({ id: "nope" }))).status).toBe(404);
  expect((await (await P()).POST(req("POST", "/api/products", product("p-1", "OTHER")))).status).toBe(409);
});

run("PATCH cannot change the id in the path through the body", async () => {
  expect((await (await PID()).PATCH(req("PATCH", "/api/products/p-1", product("p-other", "L1")), ctx({ id: "p-1" }))).status).toBe(400);
});

run("a price change writes an audit row with who and old/new values", async () => {
  const res = await (await PID()).PATCH(req("PATCH", "/api/products/p-1", product("p-1", "L1", { sellingPrice: 12 })), ctx({ id: "p-1" }));
  expect(res.status).toBe(200);
  const row = await mongoose.connection.db!.collection("auditlogs").findOne({ entityId: "p-1", action: "product.price" });
  expect(row).toMatchObject({ actorId: owner, meta: { sellingPrice: { from: 9, to: 12 } } });
});

run("salesman sees only assigned warehouses, owner sees all", async () => {
  expect((await (await (await W()).GET(req("GET", "/api/warehouses"))).json()).warehouses).toHaveLength(2);
  await signInAs(clerk);
  const list = (await (await (await W()).GET(req("GET", "/api/warehouses"))).json()).warehouses;
  expect(list.map((w: { id: string }) => w.id)).toEqual(["w-1"]);
});

run("duplicate warehouse code is 409", async () => {
  expect((await (await W()).POST(req("POST", "/api/warehouses", { id: "w-9", name: "Dup", code: "WH1", active: true }))).status).toBe(409);
});

run("a cross-site or non-JSON write is refused before anything runs", async () => {
  expect((await (await P()).POST(req("POST", "/api/products", product("p-5", "L5"), { "sec-fetch-site": "cross-site" }))).status).toBe(403);
  expect((await (await P()).POST(req("POST", "/api/products", product("p-5", "L5"), { "content-type": "text/plain" }))).status).toBe(415);
});

run("API answers are never cached by the browser or a proxy", async () => {
  for (const res of [await (await P()).GET(req("GET", "/api/products")), await (await W()).GET(req("GET", "/api/warehouses"))]) expect(res.headers.get("cache-control")).toBe("no-store");
  await signInAs(null);
  expect((await (await P()).GET(req("GET", "/api/products"))).headers.get("cache-control")).toBe("no-store"); // errors too
});
