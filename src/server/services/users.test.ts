import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ctx, makeUser, req, resetDb, signInAs } from "../test-session";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
vi.mock("next/headers", async () => (await import("../test-session")).headersMock);
const mailed: string[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<void>) => void fn() })); // no request scope in tests: run at once
vi.mock("@/server/mail", () => ({ sendInviteMail: async (to: string) => void mailed.push(to) }));
vi.mock("@/server/mongo", async () => (await import("../test-session")).mongoMock);

const run = process.env.MONGODB_URI ? test : test.skip;
const U = () => import("@/app/api/users/route");
const UID = () => import("@/app/api/users/[id]/route");
const S = () => import("./users");
const sessions = async (userId: string) => (await import("../models")).SessionModel.countDocuments({ userId });
const me = (id: string, role: "owner" | "warehouse") => ({ id, name: id, email: `${id}@example.com`, role, warehouseIds: [] as string[] });

let owner = "", owner2 = "", clerk = "";
const invite = (extra = {}) => ({ id: crypto.randomUUID(), name: "New Person", email: `new-${crypto.randomUUID()}@example.com`, role: "warehouse", warehouseIds: ["w-1"], ...extra });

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
  mailed.length = 0;
  if (!process.env.MONGODB_URI) return;
  await resetDb();
  owner = await makeUser("owner");
  owner2 = await makeUser("owner");
  clerk = await makeUser("warehouse", ["w-1"]);
  await (await import("../models")).WarehouseModel.create({ _id: "w-1", name: "Main", code: "WH1" });
  await signInAs(owner);
});

run("no cookie is 401 and a salesman is 403 on every users route", async () => {
  await signInAs(null);
  expect((await (await U()).GET(req("GET", "/api/users"))).status).toBe(401);
  await signInAs(clerk);
  expect((await (await U()).GET(req("GET", "/api/users"))).status).toBe(403);
  expect((await (await U()).POST(req("POST", "/api/users", invite()))).status).toBe(403);
  expect((await (await UID()).PATCH(req("PATCH", `/api/users/${owner}`, { role: "warehouse", warehouseIds: ["w-1"] }), ctx({ id: owner }))).status).toBe(403);
});

run("invite creates a user and nothing secret ever leaves the server", async () => {
  const body = invite();
  const res = await (await U()).POST(req("POST", "/api/users", body));
  expect(res.status).toBe(201);
  const list = await (await (await U()).GET(req("GET", "/api/users"))).json();
  const all = JSON.stringify([await res.clone().json(), list]);
  expect(all).not.toMatch(/passwordHash|trustedDevices/);
  expect(list.users.find((u: { id: string }) => u.id === body.id)).toMatchObject({ role: "warehouse", warehouseIds: ["w-1"], active: true });
  expect(mailed).toEqual([body.email]); // the new person is told where to choose a password
  const before = mailed.length;
  expect((await (await U()).POST(req("POST", "/api/users", { ...body, id: crypto.randomUUID() }))).status).toBe(409); // same email again
  expect(mailed.length).toBe(before); // a refused invite sends nothing
});

run("invite validation: unknown warehouse, warehouse role with none, duplicate email, extra keys", async () => {
  expect((await (await U()).POST(req("POST", "/api/users", invite({ warehouseIds: ["nope"] })))).status).toBe(400);
  expect((await (await U()).POST(req("POST", "/api/users", invite({ warehouseIds: [] })))).status).toBe(400);
  const dup = invite();
  expect((await (await U()).POST(req("POST", "/api/users", dup))).status).toBe(201);
  expect((await (await U()).POST(req("POST", "/api/users", invite({ email: dup.email })))).status).toBe(409);
  expect((await (await U()).POST(req("POST", "/api/users", { ...invite(), passwordHash: "x" }))).status).toBe(400);
  expect((await (await U()).POST(req("POST", "/api/users", { ...invite(), email: { $ne: null } }))).status).toBe(400);
});

run("disabling, demoting or re-assigning a user deletes their sessions", async () => {
  for (const patch of [{ active: false }, { role: "owner" }, { warehouseIds: [] as string[], role: "warehouse" }]) {
    await signInAs(clerk);
    await signInAs(owner);
    expect(await sessions(clerk)).toBeGreaterThan(0);
    const res = await (await UID()).PATCH(req("PATCH", `/api/users/${clerk}`, patch), ctx({ id: clerk }));
    if ("warehouseIds" in patch) expect(res.status).toBe(400); // a salesman needs a warehouse, so nothing changed
    else { expect(res.status).toBe(200); expect(await sessions(clerk)).toBe(0); }
    await (await import("../models")).UserModel.updateOne({ _id: clerk }, { role: "warehouse", active: true, warehouseIds: ["w-1"] });
  }
});

run("the last active owner cannot be demoted or disabled, and nobody can disable themselves", async () => {
  await (await import("../models")).UserModel.updateOne({ _id: owner2 }, { active: false });
  expect((await (await UID()).PATCH(req("PATCH", `/api/users/${owner}`, { role: "warehouse", warehouseIds: ["w-1"] }), ctx({ id: owner }))).status).toBe(400);
  expect((await (await UID()).PATCH(req("PATCH", `/api/users/${owner}`, { active: false }), ctx({ id: owner }))).status).toBe(400);
  await (await import("../models")).UserModel.updateOne({ _id: owner2 }, { active: true });
  expect((await (await UID()).PATCH(req("PATCH", `/api/users/${owner}`, { active: false }), ctx({ id: owner }))).status).toBe(400); // own account, even with another owner
});

run("two owners demoting each other at the same moment leave one owner", async () => {
  const { updateUser } = await S();
  const a = me(owner, "owner"), b = me(owner2, "owner");
  const results = await Promise.allSettled([
    updateUser(a, owner2, { role: "warehouse", warehouseIds: ["w-1"] }),
    updateUser(b, owner, { role: "warehouse", warehouseIds: ["w-1"] }),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const { UserModel } = await import("../models");
  expect(await UserModel.countDocuments({ role: "owner", active: true })).toBe(1);
});

run("PATCH of an unknown user is 404, unknown keys are 400, and changes are audited", async () => {
  expect((await (await UID()).PATCH(req("PATCH", "/api/users/nope", { name: "X" }), ctx({ id: "nope" }))).status).toBe(404);
  expect((await (await UID()).PATCH(req("PATCH", `/api/users/${clerk}`, { passwordHash: "x" }), ctx({ id: clerk }))).status).toBe(400);
  expect((await (await UID()).PATCH(req("PATCH", `/api/users/${clerk}`, {}), ctx({ id: clerk }))).status).toBe(400);
  expect((await (await UID()).PATCH(req("PATCH", `/api/users/${clerk}`, { active: false }), ctx({ id: clerk }))).status).toBe(200);
  const row = await mongoose.connection.db!.collection("auditlogs").findOne({ entityId: clerk, action: "user.update" });
  expect(row).toMatchObject({ actorId: owner, meta: { active: false } });
});
