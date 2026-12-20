import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { makeUser, resetDb } from "../test-session";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
const run = process.env.MONGODB_URI ? test : test.skip;
const S = () => import("./invites");
const M = () => import("../models");
const A = () => import("../auth");

const who = (id: string, role: "owner" | "warehouse", warehouseIds: string[] = []) => ({ id, name: `name-${id.slice(0, 4)}`, email: `${id}@example.com`, role, warehouseIds });
const input = (over: Record<string, unknown> = {}) => ({ name: "Sam", email: "sam@example.com", role: "warehouse" as const, warehouseIds: ["w-1"], jobTitle: "Counter staff", ...over });
let admin = who("", "owner");

beforeAll(async () => { if (process.env.MONGODB_URI) { await mongoose.connect(process.env.MONGODB_URI, { dbName: "northstock_test" }); await resetDb(true); } });
afterAll(async () => { if (process.env.MONGODB_URI) { await resetDb(true); await mongoose.disconnect(); } });
beforeEach(async () => {
  if (!process.env.MONGODB_URI) return;
  await resetDb();
  admin = who(await makeUser("owner"), "owner");
  await (await M()).WarehouseModel.create([{ _id: "w-1", name: "Main", code: "WH1" }, { _id: "w-2", name: "Second", code: "WH2" }]);
});

run("an invite makes no account, stores no plain code, and only an admin can send one", async () => {
  const { createInvite } = await S(), m = await M();
  const { invite, code } = await createInvite(admin, input());
  expect(code).toMatch(/^\d{6}$/);
  expect(invite).toMatchObject({ email: "sam@example.com", jobTitle: "Counter staff", warehouseIds: ["w-1"] });
  expect(await m.UserModel.countDocuments({ email: "sam@example.com" })).toBe(0);
  expect(JSON.stringify(await m.InviteModel.findById(invite.id).lean())).not.toContain(code);
  const clerk = who(await makeUser("warehouse", ["w-1"]), "warehouse", ["w-1"]);
  await expect(createInvite(clerk, input({ email: "x@example.com" }))).rejects.toMatchObject({ status: 403 });
});

run("invite rules: real warehouses, at least one for a salesman, and nobody invited twice", async () => {
  const { createInvite } = await S();
  await expect(createInvite(admin, input({ warehouseIds: ["nope"] }))).rejects.toMatchObject({ status: 400 });
  await expect(createInvite(admin, input({ warehouseIds: [] }))).rejects.toMatchObject({ status: 400 });
  await createInvite(admin, input());
  await expect(createInvite(admin, input())).rejects.toMatchObject({ status: 409 }); // already invited: resend instead
  await expect(createInvite(admin, input({ email: `${admin.id}@example.com` }))).rejects.toMatchObject({ status: 409 }); // already has an account
});

run("joining with the code creates the account with who invited them, and the code works once", async () => {
  const { createInvite, acceptInvite } = await S(), m = await M();
  const { verifyPassword } = await import("../password");
  const { invite, code } = await createInvite(admin, input());
  const joined = await acceptInvite("sam@example.com", code, "a-long-password");
  expect(joined.user).toMatchObject({ name: "Sam", role: "warehouse", warehouseIds: ["w-1"], jobTitle: "Counter staff", invitedBy: admin.id, invitedByName: admin.name });
  expect(joined.warehouses).toEqual([{ id: "w-1", name: "Main" }]);
  const row = await m.UserModel.findOne({ email: "sam@example.com" }).lean();
  expect(await verifyPassword("a-long-password", row!.passwordHash)).toBe(true);
  expect(row!.seq).toBeGreaterThan(0); // so owners' devices pick the new person up
  expect((await m.InviteModel.findById(invite.id).lean())?.status).toBe("accepted");
  await expect(acceptInvite("sam@example.com", code, "another-long-password")).rejects.toBeDefined(); // used up
});

run("five wrong codes lock the invite; a resend gives a fresh code and the old one stops working", async () => {
  const { createInvite, acceptInvite, resendInvite } = await S(), { WRONG_CODE } = await A();
  const { invite, code } = await createInvite(admin, input());
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) await expect(acceptInvite("sam@example.com", wrong, "a-long-password")).rejects.toBe(WRONG_CODE);
  await expect(acceptInvite("sam@example.com", code, "a-long-password")).rejects.toBeDefined(); // locked even for the right code
  const again = await resendInvite(admin, invite.id);
  expect(await (await M()).UserModel.countDocuments({ email: "sam@example.com" })).toBe(0);
  if (again.code !== code) await expect(acceptInvite("sam@example.com", code, "a-long-password")).rejects.toBeDefined();
  expect((await acceptInvite("sam@example.com", again.code, "a-long-password")).user.email).toBe("sam@example.com");
});

run("an unknown email, an expired invite and a cancelled invite all look the same as a wrong code", async () => {
  const { createInvite, acceptInvite, cancelInvite, listInvites } = await S(), m = await M(), { BAD_CODE } = await A();
  const a = await createInvite(admin, input({ email: "a@example.com" })), b = await createInvite(admin, input({ email: "b@example.com" }));
  await expect(acceptInvite("nobody@example.com", "123456", "a-long-password")).rejects.toBe(BAD_CODE);
  await m.InviteModel.updateOne({ _id: a.invite.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  await expect(acceptInvite("a@example.com", a.code, "a-long-password")).rejects.toBe(BAD_CODE);
  await cancelInvite(admin, b.invite.id);
  await expect(acceptInvite("b@example.com", b.code, "a-long-password")).rejects.toBe(BAD_CODE);
  expect((await listInvites(admin)).map((i) => i.email)).toEqual(["a@example.com"]); // cancelled is gone; expired is shown so it can be resent
  expect((await listInvites(admin))[0].expired).toBe(true);
});
