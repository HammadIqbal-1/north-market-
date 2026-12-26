import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/db/local-db";
import { listFailed } from "./outbox";
import { answersSeenAt, markAnswersSeen } from "./returns";
import { adoptAccount, cancelInvite, editUser, inviteUser, listInvites, resendInvite } from "./users";

afterEach(() => vi.unstubAllGlobals());
beforeEach(async () => {
  await Promise.all([db.users, db.warehouses, db.outbox].map((t) => t.clear()));
  await db.warehouses.add({ id: "w1", name: "One", code: "W1", active: true });
});

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const wireInvite = (over = {}) => ({ id: "i1", name: "Bo", email: "bo@example.com", jobTitle: "Counter staff", role: "warehouse", warehouseIds: ["w1"], invitedAt: 1, expiresAt: 2, expired: false, ...over });
const wireUser = (over = {}) => ({ id: "u1", name: "Bo", email: "bo@example.com", role: "warehouse", warehouseIds: ["w1"], active: true, seq: 4, ...over });

it("inviting asks the server and returns the pending invite; no person is created on this device and nothing is queued", async () => {
  const fetchMock = vi.fn(async () => json({ invite: wireInvite() }, 201));
  vi.stubGlobal("fetch", fetchMock);
  const i = await inviteUser({ name: "Bo", email: "bo@example.com", role: "warehouse", warehouseIds: ["w1"], jobTitle: "Counter staff" });
  expect(i).toMatchObject({ id: "i1", email: "bo@example.com", jobTitle: "Counter staff" });
  expect(await db.users.count()).toBe(0); // the account appears only when they join and the next pull brings it
  expect(await db.outbox.count()).toBe(0);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/users");
  expect(JSON.parse(String(init.body))).toEqual({ name: "Bo", email: "bo@example.com", role: "warehouse", warehouseIds: ["w1"], jobTitle: "Counter staff" });
});

it("listing, resending and cancelling invites call the owner-only invite routes", async () => {
  const fetchMock = vi.fn(async (_u: string, init?: RequestInit) => json(init?.method === "DELETE" ? { ok: true } : init?.method === "POST" ? { invite: wireInvite() } : { invites: [wireInvite()] }));
  vi.stubGlobal("fetch", fetchMock);
  expect((await listInvites())[0].id).toBe("i1");
  expect((await resendInvite("i1")).id).toBe("i1");
  await cancelInvite("i1");
  expect(fetchMock.mock.calls.map((c) => `${(c[1] as RequestInit | undefined)?.method ?? "GET"} ${c[0]}`)).toEqual(["GET /api/invites", "POST /api/invites/i1", "DELETE /api/invites/i1"]);
});

it("inviting first sends the warehouse changes still waiting, so the server knows the warehouse", async () => {
  await db.outbox.add({ transactionId: "w-t", kind: "warehouse", payload: { id: "w1", name: "Main", code: "WH1", active: true }, state: "pending", attempts: 0, nextAttemptAt: 0, createdAt: 1 });
  const order: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    order.push(url);
    return url === "/api/sync/push" ? json({ results: [{ transactionId: "w-t", status: "accepted" }] }) : json({ invite: wireInvite() }, 201);
  }));
  await inviteUser({ name: "Bo", email: "bo@example.com", role: "warehouse", warehouseIds: ["w1"], jobTitle: "" });
  expect(order).toEqual(["/api/sync/push", "/api/users"]);
});

it("offline: inviting says so and creates nothing on this device", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
  await expect(inviteUser({ name: "Bo", email: "bo@example.com", role: "warehouse", warehouseIds: ["w1"], jobTitle: "" })).rejects.toThrow(/offline/i);
  expect(await db.users.count()).toBe(0);
});

it("the server's refusal (e.g. the last admin) reaches the screen as a readable message and changes nothing", async () => {
  await db.users.put({ id: "u1", name: "Ana", username: "ana@example.com", email: "ana@example.com", role: "owner", warehouseIds: [], active: true, createdAt: 1 });
  vi.stubGlobal("fetch", vi.fn(async () => json({ error: "There must always be an active admin." }, 400)));
  await expect(editUser("u1", { active: false })).rejects.toThrow(/active admin/);
  expect((await db.users.get("u1"))?.active).toBe(true);
});

it("editing sends a PATCH with only what changed and stores the server's answer", async () => {
  await db.users.put({ id: "u1", name: "Bo", username: "bo@example.com", email: "bo@example.com", role: "warehouse", warehouseIds: ["w1"], active: true, createdAt: 1 });
  const fetchMock = vi.fn(async () => json({ user: wireUser({ active: false }) }));
  vi.stubGlobal("fetch", fetchMock);
  expect((await editUser("u1", { active: false })).active).toBe(false);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect([url, init.method, init.body]).toEqual(["/api/users/u1", "PATCH", JSON.stringify({ active: false })]);
  expect((await db.users.get("u1"))?.active).toBe(false);
});

it("lists the changes the server refused, with what they were and why", async () => {
  await db.outbox.bulkAdd([
    { transactionId: "a", kind: "bill", payload: { id: "b", kind: "sale", billNo: "S-WH1-0007", warehouseId: "w1", lines: [], total: 0, createdBy: "u", clientCreatedAt: 1, sync: "failed" }, state: "failed", attempts: 1, nextAttemptAt: 0, createdAt: 2, lastError: "Only 1 in stock." },
    { transactionId: "b", kind: "warehouse", payload: { id: "w", name: "Dock", code: "DK", active: true }, state: "pending", attempts: 0, nextAttemptAt: 0, createdAt: 1 },
  ]);
  const failed = await listFailed();
  expect(failed).toHaveLength(1);
  expect(failed[0]).toMatchObject({ id: "a", what: "Sale S-WH1-0007", reason: "Only 1 in stock." });
});

const me = (id: string) => ({ id, name: id, email: `${id}@example.com`, role: "owner" as const, warehouseIds: [] as string[] });
const wipeAll = async () => { for (const t of db.tables) await t.clear(); };

it("the first server sign-in clears every table, including leftover dummy data and its unsent queue", async () => {
  await wipeAll();
  await db.products.add({ id: "demo", name: "Dummy", sku: "D", category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 0, active: true, updatedAt: 0 });
  await db.warehouses.add({ id: "demo-w", name: "Dummy WH", code: "DW", active: true });
  await db.stock.put({ productId: "demo", warehouseId: "demo-w", quantity: 50 });
  await db.outbox.add({ transactionId: "t", kind: "warehouse", payload: { id: "demo-w", name: "Dummy WH", code: "DW", active: true }, state: "pending", attempts: 0, nextAttemptAt: 0, createdAt: 0 });
  await db.meta.put({ key: "cursor", value: 99 });
  await adoptAccount(me("o1"));
  expect(await db.products.count()).toBe(0);
  expect(await db.warehouses.count()).toBe(0);
  expect(await db.stock.count()).toBe(0);
  expect(await db.outbox.count()).toBe(0);
  expect(await db.meta.get("cursor")).toBeUndefined();
  expect((await db.meta.get("boundUser"))?.value).toBe("o1");
  expect(await db.users.count()).toBe(1);
});

it("signing in again as the same person keeps everything on the device", async () => {
  await wipeAll();
  await adoptAccount(me("o1"));
  await db.products.add({ id: "p", name: "Real", sku: "R", category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 0, active: true, updatedAt: 0 });
  await db.outbox.add({ transactionId: "t", kind: "warehouse", payload: { id: "w", name: "W", code: "WW", active: true }, state: "pending", attempts: 0, nextAttemptAt: 0, createdAt: 0 });
  await adoptAccount(me("o1"));
  expect(await db.products.count()).toBe(1);
  expect(await db.outbox.count()).toBe(1);
});

it("a different person is blocked, and nothing is deleted, while this device still has unsent changes", async () => {
  await wipeAll();
  await adoptAccount(me("o1"));
  await db.products.add({ id: "p", name: "Real", sku: "R", category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 0, active: true, updatedAt: 0 });
  await db.outbox.add({ transactionId: "t", kind: "warehouse", payload: { id: "w", name: "W", code: "WW", active: true }, state: "failed", attempts: 1, nextAttemptAt: 0, createdAt: 0, lastError: "no" });
  await expect(adoptAccount(me("o2"))).rejects.toThrow(/unsent changes/);
  expect(await db.products.count()).toBe(1);
  expect(await db.outbox.count()).toBe(1);
  expect((await db.meta.get("boundUser"))?.value).toBe("o1");
});

it("a different person gets a clean device once everything has been sent", async () => {
  await wipeAll();
  await adoptAccount(me("o1"));
  await db.products.add({ id: "p", name: "Real", sku: "R", category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 0, active: true, updatedAt: 0 });
  await adoptAccount(me("o2"));
  expect(await db.products.count()).toBe(0);
  expect((await db.meta.get("boundUser"))?.value).toBe("o2");
});

it("a salesman's device from an older build drops colleagues' bills once, keeping their own and anything unsent", async () => {
  await wipeAll();
  const clerk = { ...me("c1"), role: "warehouse" as const, warehouseIds: ["w1"] };
  await adoptAccount(clerk);
  await db.meta.put({ key: "access", value: "warehouse:w1" }); // the stamp older builds wrote
  const bill = (id: string, createdBy: string, sync: "synced" | "pending" = "synced") => ({ id, kind: "sale" as const, billNo: id, warehouseId: "w1", lines: [], total: 0, createdBy, clientCreatedAt: 1, sync });
  const ret = (id: string, billId: string, createdBy: string) => ({ id, returnNo: id, billId, billNo: billId, warehouseId: "w1", lines: [], total: 0, reason: "other" as const, restock: true, createdBy, clientCreatedAt: 1, sync: "synced" as const });
  await db.bills.bulkAdd([bill("mine", "c1"), bill("theirs", "c2"), bill("unsent", "c2", "pending")]);
  await db.returns.bulkAdd([ret("admin-on-mine", "mine", "o1"), ret("on-theirs", "theirs", "c2")]);
  await adoptAccount(clerk);
  expect((await db.bills.toArray()).map((b) => b.id).sort()).toEqual(["mine", "unsent"]);
  expect((await db.returns.toArray()).map((r) => r.id)).toEqual(["admin-on-mine"]);
});

it("what a salesman has read stays read after someone else signs in on the same device and back", async () => {
  await wipeAll();
  const clerk = { ...me("c1"), role: "warehouse" as const, warehouseIds: ["w1"] };
  await adoptAccount(clerk);
  await markAnswersSeen("c1", 500);
  await adoptAccount(me("o1"));
  expect(await answersSeenAt("o1")).toBe(0); // one person's mark is never another's
  await adoptAccount(clerk);
  expect(await answersSeenAt("c1")).toBe(500);
});
