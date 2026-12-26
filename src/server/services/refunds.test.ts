import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Command } from "@/lib/validation/sync";
import { ctx, makeUser, req, resetDb, signInAs } from "../test-session";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
vi.mock("next/headers", async () => (await import("../test-session")).headersMock);
vi.mock("@/server/mongo", async () => (await import("../test-session")).mongoMock);
const later: Promise<unknown>[] = [];
vi.mock("next/server", () => ({ after: (fn: () => unknown) => { later.push(Promise.resolve(fn())); } }));
const mails: { to: string; html: string; attachments: { filename: string; content: Buffer }[] }[] = [];
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: async (m: (typeof mails)[number]) => { mails.push(m); } }) } }));

const run = process.env.MONGODB_URI ? test : test.skip;
const M = () => import("../models");
const id = () => crypto.randomUUID();
let owner = "", clerk = "", other = "";

const push = async (...items: Command[]) => {
  const res = await (await import("@/app/api/sync/push/route")).POST(req("POST", "/api/sync/push", { deviceId: "d", items }));
  await Promise.all(later.splice(0));
  return (await res.json()).results as { status: string; reason?: string }[];
};
const pull = async () => (await (await import("@/app/api/sync/pull/route")).GET(req("GET", "/api/sync/pull?cursor=0"))).json();
const decide = async (rid: string, decision: "approve" | "reject") =>
  (await import("@/app/api/returns/[id]/route")).POST(req("POST", `/api/returns/${rid}`, { decision }), ctx({ id: rid }));

const lines = (quantity: number) => [{ productId: "p-1", name: "x", sku: "x", quantity, unitPrice: 9 }];
const sale = (billId = id(), quantity = 2): Command =>
  ({ kind: "bill", transactionId: billId, clientCreatedAt: 1, payload: { id: billId, kind: "sale", billNo: "S-1", warehouseId: "w-1", lines: lines(quantity) } });
const ret = (billId: string, quantity: number, rid = id()): Command =>
  ({ kind: "return", transactionId: rid, clientCreatedAt: 1, payload: { id: rid, returnNo: "R-1", billId, billNo: "S-1", warehouseId: "w-1", lines: lines(quantity), reason: "other", restock: true } });
const stock = async () => (await (await M()).StockModel.findOne({ productId: "p-1", warehouseId: "w-1" }).lean())?.quantity;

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
  vi.stubEnv("SMTP_HOST", "smtp.test"); vi.stubEnv("SMTP_USER", "u"); vi.stubEnv("SMTP_PASS", "p"); // nodemailer is mocked: nothing is sent
  vi.stubEnv("APP_URL", "https://stock.test");
  await resetDb();
  mails.length = 0;
  owner = await makeUser("owner");
  clerk = await makeUser("warehouse", ["w-1"], "<b>Sam</b>");
  other = await makeUser("warehouse", ["w-1"]);
  const m = await M();
  await m.WarehouseModel.create({ _id: "w-1", name: "Main", code: "WH1", seq: 1 });
  await m.ProductModel.create({ _id: "p-1", name: "Lamp", sku: "L1", purchasePrice: 5, sellingPrice: 9, seq: 2 });
  await m.StockModel.create({ productId: "p-1", warehouseId: "w-1", quantity: 10, seq: 3 });
});

/** The salesman sells 2 and asks to take `quantity` back. */
async function request(quantity = 2) {
  const billId = id(), rid = id();
  await signInAs(clerk);
  const results = await push(sale(billId), ret(billId, quantity, rid));
  expect(results, JSON.stringify(results)).toMatchObject([{ status: "accepted" }, { status: "accepted" }]); // fail here, not later, if the setup didn't save
  return { billId, rid };
}

run("a salesman's return is only a request: no stock moves, and the client cannot set the status", async () => {
  const { rid, billId } = await request();
  expect((await (await M()).ReturnModel.findById(rid).lean())?.status).toBe("requested");
  expect(await stock()).toBe(8);
  expect((await push(ret(billId, 1)))[0].status).toBe("rejected"); // requested pieces can't be asked for twice
  const forged = ret(billId, 1) as Command & { payload: Record<string, unknown> };
  forged.payload.status = "approved";
  const res = await (await import("@/app/api/sync/push/route")).POST(req("POST", "/api/sync/push", { deviceId: "d", items: [forged] }));
  expect(res.status).toBe(400);
});

run("approving moves stock once, even when two admins tap at the same time", async () => {
  const { rid } = await request();
  await signInAs(owner);
  const answers = await Promise.all([decide(rid, "approve"), decide(rid, "approve")]);
  expect(answers.map((a) => a.status)).toEqual([200, 200]);
  expect((await decide(rid, "reject")).status).toBe(409);
  expect(await stock()).toBe(10);
  expect((await (await M()).ReturnModel.findById(rid).lean())).toMatchObject({ status: "approved", decidedBy: owner });
});

run("only an admin decides; a rejected request moves nothing and frees the pieces", async () => {
  const { rid, billId } = await request();
  expect((await decide(rid, "approve")).status).toBe(403);
  await signInAs(owner);
  expect((await decide(rid, "reject")).status).toBe(200);
  expect(await stock()).toBe(8);
  await signInAs(clerk);
  expect((await push(ret(billId, 2)))[0].status).toBe("accepted");
});

run("a salesman cannot ask for a refund on a colleague's sale", async () => {
  const { billId } = await request(1);
  await signInAs(other);
  expect((await push(ret(billId, 1)))[0]).toMatchObject({ status: "rejected", reason: "That sale isn't on the server." });
});

run("a salesman pulls only their own bills, plus any return against them", async () => {
  const { billId } = await request(1);
  await signInAs(other);
  const theirs = id();
  await push(sale(theirs));
  await signInAs(owner);
  const byAdmin = id();
  await push(ret(billId, 1, byAdmin));
  expect((await pull()).bills).toHaveLength(2);
  await signInAs(clerk);
  const mine = await pull();
  expect(mine.bills.map((b: { id: string }) => b.id)).toEqual([billId]);
  expect(mine.returns.map((r: { id: string }) => r.id)).toContain(byAdmin);
  await signInAs(other);
  expect((await pull()).returns).toEqual([]);
});

run("admins get one email per request, not again on a resend, with names escaped", async () => {
  const billId = id(), cmd = ret(billId, 1);
  await signInAs(clerk);
  const named = sale(billId) as Command & { payload: { customerName?: string } };
  named.payload.customerName = "Sara Khan";
  await push(named, cmd);
  await push(cmd);
  await signInAs(owner);
  expect((await pull()).bills).toMatchObject([{ customerName: "Sara Khan" }]);
  const ownerEmail = (await (await M()).UserModel.findById(owner).lean())!.email;
  expect(mails.map((m) => m.to)).toEqual([ownerEmail]);
  expect(mails[0].html).toContain("&lt;b&gt;Sam&lt;/b&gt;");
  expect(mails[0].html).toContain("https://stock.test/returns");
  // The email stays short: the amount and who it is for. The items are in the attached PDF.
  for (const part of ["$9.00", "Sara Khan", "S-WH1-", "attached PDF"]) expect(mails[0].html, part).toContain(part);
  expect(mails[0].html).not.toContain("Lamp");
  expect(mails[0].attachments[0].filename).toMatch(/^bill-S-WH1-\d+\.pdf$/);
  expect(mails[0].attachments[0].content.subarray(0, 5).toString()).toBe("%PDF-");
});

/* ---- POST /api/returns/[id] ---- */
const call = async (rid: string, body: unknown, headers: Record<string, string> = {}) =>
  (await import("@/app/api/returns/[id]/route")).POST(req("POST", "/api/returns/x", body, headers), ctx({ id: rid }));
const statusOf = async (rid: string) => (await (await M()).ReturnModel.findById(rid).lean())?.status;

run("no cookie, a forged cookie, a switched-off admin, cross-site and non-JSON calls are all refused", async () => {
  const { rid } = await request();
  await signInAs(null);
  expect((await decide(rid, "approve")).status).toBe(401);
  await signInAs("forged:nope");
  expect((await decide(rid, "approve")).status).toBe(401);
  await signInAs(owner);
  expect((await call(rid, { decision: "approve" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  expect((await call(rid, { decision: "approve" }, { "content-type": "text/plain" })).status).toBe(415);
  await (await M()).UserModel.updateOne({ _id: owner }, { active: false });
  expect((await decide(rid, "approve")).status).toBe(401);
  expect(await statusOf(rid)).toBe("requested");
  expect(await stock()).toBe(8);
});

run("a bad body is 400 or 413, an unknown id is 404, and nothing changes", async () => {
  const { rid } = await request();
  await signInAs(owner);
  for (const body of [{}, { decision: "maybe" }, { decision: { $ne: null } }, { decision: "approve", status: "approved" }, "{nope", "null"])
    expect((await call(rid, body)).status, JSON.stringify(body)).toBe(400);
  expect((await call(rid, `{"decision":"${"a".repeat(3000)}"}`)).status).toBe(413);
  for (const bad of ["nope", "$ne", "x".repeat(500)]) expect((await decide(bad, "approve")).status).toBe(404);
  expect(await statusOf(rid)).toBe("requested");
  const res = await decide(rid, "approve");
  expect(res.headers.get("cache-control")).toBe("no-store");
});

run("approve and reject racing: exactly one wins and stock matches the winner", async () => {
  const { rid } = await request();
  await signInAs(owner);
  const [a, r] = await Promise.all([decide(rid, "approve"), decide(rid, "reject")]);
  expect([a.status, r.status].sort()).toEqual([200, 409]);
  expect(await stock()).toBe(a.status === 200 ? 10 : 8);
  expect(await (await M()).AuditLogModel.countDocuments({ action: /^return\./ })).toBe(1);
});

run("a closed warehouse blocks approval and keeps the request, which can still be rejected", async () => {
  const { rid } = await request();
  await (await M()).WarehouseModel.updateOne({ _id: "w-1" }, { active: false });
  await signInAs(owner);
  expect((await decide(rid, "approve")).status).toBe(409);
  expect(await statusOf(rid)).toBe("requested");
  expect((await decide(rid, "reject")).status).toBe(200);
  expect(await stock()).toBe(8);
});

run("approving a faulty request records it without touching stock, and the salesman's next pull shows the answer", async () => {
  const billId = id(), rid = id(), cmd = ret(billId, 1, rid) as Command & { payload: { restock: boolean } };
  cmd.payload.restock = false;
  await signInAs(clerk);
  await push(sale(billId), cmd);
  const before = (await pull()).cursor;
  await signInAs(owner);
  expect((await decide(rid, "approve")).status).toBe(200);
  expect(await stock()).toBe(8);
  await signInAs(clerk);
  const next = await (await (await import("@/app/api/sync/pull/route")).GET(req("GET", `/api/sync/pull?cursor=${before}`))).json();
  expect(next.returns).toMatchObject([{ id: rid, status: "approved" }]);
});

run("a return from before approval existed counts as approved: approve is a no-op, reject is refused", async () => {
  const { rid } = await request();
  const m = await M();
  await m.ReturnModel.collection.updateOne({ _id: rid as never }, { $unset: { status: "" } });
  await signInAs(owner);
  expect((await decide(rid, "approve")).status).toBe(200);
  const res = await decide(rid, "reject");
  expect(res.status).toBe(409);
  expect((await res.json()).error).toBe("This request was already approved.");
  expect(await stock()).toBe(8);
});

run("more than 60 decisions a minute from one admin are throttled", async () => {
  await signInAs(owner);
  const codes: number[] = [];
  for (let i = 0; i < 61; i++) codes.push((await decide("nope", "approve")).status);
  expect(codes.slice(0, 60).every((c) => c === 404)).toBe(true);
  expect(codes[60]).toBe(429);
});

run("the admin's note is kept, reaches the salesman, and is limited to 300 characters", async () => {
  const { rid } = await request();
  await signInAs(owner);
  expect((await call(rid, { decision: "reject", note: "x".repeat(301) })).status).toBe(400);
  expect((await call(rid, { decision: "reject", note: "  Box was opened  " })).status).toBe(200);
  await signInAs(clerk);
  expect((await pull()).returns).toMatchObject([{ id: rid, status: "rejected", decisionNote: "Box was opened", decidedByName: "owner", decidedAt: expect.any(Number) }]);
});
