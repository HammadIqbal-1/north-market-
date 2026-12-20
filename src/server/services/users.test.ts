import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ctx, makeUser, req, resetDb, signInAs } from "../test-session";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
vi.mock("next/headers", async () => (await import("../test-session")).headersMock);
const mailed: { to: string; code: string }[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<void>) => void fn() })); // no request scope in tests: run at once
vi.mock("@/server/mail", () => ({ sendInviteMail: async (to: string, _name: string, code: string) => void mailed.push({ to, code }) }));
vi.mock("@/server/mongo", async () => (await import("../test-session")).mongoMock);

const run = process.env.MONGODB_URI ? test : test.skip;
const U = () => import("@/app/api/users/route");
const INV = () => import("@/app/api/invites/route");
const INVID = () => import("@/app/api/invites/[id]/route");
const JOIN = () => import("@/app/api/auth/join/route");
const UID = () => import("@/app/api/users/[id]/route");
const S = () => import("./users");
const sessions = async (userId: string) => (await import("../models")).SessionModel.countDocuments({ userId });
const me = (id: string, role: "owner" | "warehouse") => ({ id, name: id, email: `${id}@example.com`, role, warehouseIds: [] as string[] });

let owner = "", owner2 = "", clerk = "";
const invite = (extra = {}) => ({ name: "New Person", email: `new-${crypto.randomUUID()}@example.com`, role: "warehouse", warehouseIds: ["w-1"], jobTitle: "Counter staff", ...extra });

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

run("an invite is saved and its code is emailed once, never returned, and nothing secret leaves the server", async () => {
  const body = invite();
  const res = await (await U()).POST(req("POST", "/api/users", body));
  expect(res.status).toBe(201);
  const created = await res.json();
  expect(mailed).toHaveLength(1);
  expect(mailed[0]).toMatchObject({ to: body.email, code: expect.stringMatching(/^\d{6}$/) });
  const pending = await (await (await INV()).GET(req("GET", "/api/invites"))).json();
  const all = JSON.stringify([created, pending, await (await (await U()).GET(req("GET", "/api/users"))).json()]);
  expect(all).not.toContain(mailed[0].code); // the code only ever goes to the inbox
  expect(all).not.toMatch(/passwordHash|trustedDevices|codeHash/);
  expect(pending.invites.find((i: { email: string }) => i.email === body.email)).toMatchObject({ jobTitle: "Counter staff", warehouseIds: ["w-1"] });
  expect((await (await U()).POST(req("POST", "/api/users", body))).status).toBe(409); // same email again
  expect(mailed).toHaveLength(1); // a refused invite sends nothing
});

run("joining through /api/auth/join signs the person in, and a wrong code is refused", async () => {
  const body = invite();
  await (await U()).POST(req("POST", "/api/users", body));
  const join = async (code: string) => (await JOIN()).POST(req("POST", "/api/auth/join", { email: body.email, code, password: "a-long-password" }));
  const wrong = mailed[0].code === "000000" ? "111111" : "000000";
  expect((await join(wrong)).status).toBe(400);
  const ok = await join(mailed[0].code);
  expect(ok.status).toBe(200);
  const out = await ok.json();
  expect(out.user).toMatchObject({ name: "New Person", role: "warehouse", jobTitle: "Counter staff", invitedBy: owner });
  expect(out.warehouses).toEqual([{ id: "w-1", name: "Main" }]);
  expect(JSON.stringify(out)).not.toMatch(/passwordHash|codeHash/);
  expect((await join(mailed[0].code)).status).toBe(400); // used up
});

run("only an admin can list, resend or cancel invites, and resend and cancel work", async () => {
  const body = invite();
  await (await U()).POST(req("POST", "/api/users", body));
  const id = (await (await (await INV()).GET(req("GET", "/api/invites"))).json()).invites[0].id;
  await signInAs(clerk);
  expect((await (await INV()).GET(req("GET", "/api/invites"))).status).toBe(403);
  expect((await (await INVID()).POST(req("POST", `/api/invites/${id}`), ctx({ id }))).status).toBe(403);
  expect((await (await INVID()).DELETE(req("DELETE", `/api/invites/${id}`), ctx({ id }))).status).toBe(403);
  await signInAs(null);
  expect((await (await INV()).GET(req("GET", "/api/invites"))).status).toBe(401);
  await signInAs(owner);
  expect((await (await INVID()).POST(req("POST", `/api/invites/${id}`), ctx({ id }))).status).toBe(200);
  expect(mailed).toHaveLength(2); // a resend sends the new code
  expect((await (await INVID()).DELETE(req("DELETE", `/api/invites/${id}`), ctx({ id }))).status).toBe(200);
  expect((await (await INVID()).DELETE(req("DELETE", `/api/invites/${id}`), ctx({ id }))).status).toBe(404);
});

run("invite validation: unknown warehouse, warehouse role with none, duplicate email, extra keys", async () => {
  expect((await (await U()).POST(req("POST", "/api/users", invite({ warehouseIds: ["nope"] })))).status).toBe(400);
  expect((await (await U()).POST(req("POST", "/api/users", invite({ warehouseIds: [] })))).status).toBe(400);
  const dup = invite();
  expect((await (await U()).POST(req("POST", "/api/users", dup))).status).toBe(201);
  expect((await (await U()).POST(req("POST", "/api/users", invite({ email: dup.email })))).status).toBe(409);
  expect((await (await U()).POST(req("POST", "/api/users", invite({ email: `${owner}@example.com` })))).status).toBe(409); // already has an account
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
