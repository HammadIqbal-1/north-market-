import mongoose from "mongoose";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
delete process.env.FIRST_OWNER_EMAIL; // the real .env.local value would reject the test addresses
const sent: string[] = [];
vi.mock("./mail", () => ({ sendOtpMail: async (_to: string, code: string) => void sent.push(code) }));

const run = process.env.MONGODB_URI ? test : test.skip;
const A = () => import("./auth");
const last = () => sent[sent.length - 1];

// readWrite has dropCollection but not dropDatabase, so empty the test database collection by collection.
const wipe = async () => { for (const c of await mongoose.connection.db!.collections()) await c.drop(); };

beforeAll(async () => {
  if (!process.env.MONGODB_URI) return;
  await mongoose.connect(process.env.MONGODB_URI, { dbName: "northstock_test" }); // never the real database
  await wipe();
});
afterAll(async () => {
  if (!process.env.MONGODB_URI) return;
  await wipe();
  await mongoose.disconnect();
});

run("first owner: wrong code fails, right code creates the owner, a second sign-up is refused", async () => {
  const a = await A();
  await a.startSignup("Owner One", "one@example.com", "a-long-password");
  await expect(a.finishSignup("one@example.com", "000000", "a-long-password")).rejects.toMatchObject({ status: 400 });
  const owner = await a.finishSignup("one@example.com", last(), "a-long-password");
  expect(owner.role).toBe("owner");
  await expect(a.startSignup("Mallory", "evil@example.com", "another-long-pass")).rejects.toMatchObject({ status: 403 });
});

run("login: wrong password is 401, new device needs a code, trusted device skips it", async () => {
  const a = await A();
  await expect(a.startLogin("one@example.com", "wrong")).rejects.toMatchObject({ status: 401 });
  await expect(a.startLogin("nobody@example.com", "wrong")).rejects.toMatchObject({ status: 401 });
  const started = await a.startLogin("one@example.com", "a-long-password");
  expect(started).toMatchObject({ otp: true });
  const bind = (started as { bind: string }).bind;
  // right code but no (or someone else's) pending cookie: refused, and the code is not used up
  await expect(a.finishLogin("one@example.com", last())).rejects.toMatchObject({ status: 400 });
  await expect(a.finishLogin("one@example.com", last(), "someone-elses-cookie")).rejects.toMatchObject({ status: 400 });
  const user = await a.finishLogin("one@example.com", last(), bind);
  const device = await a.trustDevice(user._id);
  expect(await a.startLogin("one@example.com", "a-long-password", device)).toHaveProperty("user");
  expect(await a.startLogin("one@example.com", "a-long-password", "forged-token")).toMatchObject({ otp: true });
});

run("a code stops working after 5 wrong tries, even if the 6th is correct", async () => {
  const a = await A();
  const { bind } = (await a.startLogin("one@example.com", "a-long-password")) as { bind: string };
  const good = last();
  for (let i = 0; i < 5; i++) await expect(a.finishLogin("one@example.com", "999999", bind)).rejects.toMatchObject({ status: 400 });
  await expect(a.finishLogin("one@example.com", good, bind)).rejects.toMatchObject({ status: 400 });
});

run("rate limit trips after max hits", async () => {
  const a = await A();
  for (let i = 0; i < 3; i++) await a.limit("t:k", 3, 60);
  await expect(a.limit("t:k", 3, 60)).rejects.toMatchObject({ status: 429 });
});

run("first owner can be restricted to one email, and production fails closed without it", async () => {
  const a = await A();
  await mongoose.connection.db!.collection("users").deleteMany({});
  await mongoose.connection.db!.collection("metas").deleteMany({});
  process.env.FIRST_OWNER_EMAIL = "Boss@Example.com";
  await expect(a.startSignup("Mallory", "evil@example.com", "another-long-pass")).rejects.toMatchObject({ status: 403 });
  await a.startSignup("Boss", "boss@example.com", "another-long-pass"); // case-insensitive match
  delete process.env.FIRST_OWNER_EMAIL;
  vi.stubEnv("NODE_ENV", "production");
  await expect(a.startSignup("Boss", "boss@example.com", "another-long-pass")).rejects.toMatchObject({ status: 403 });
  vi.unstubAllEnvs();
});

run("sign-up takeover: re-registering the owner's email with another password cannot create an account the owner did not choose", async () => {
  const a = await A();
  await mongoose.connection.db!.collection("users").deleteMany({});
  await mongoose.connection.db!.collection("metas").deleteMany({});
  await a.startSignup("Owner", "owner@example.com", "owners-real-password");
  await a.startSignup("Attacker", "owner@example.com", "attackers-password-1"); // overwrites the pending sign-up; code is emailed to the owner
  const code = last();
  await expect(a.finishSignup("owner@example.com", code, "owners-real-password")).rejects.toMatchObject({ status: 400 });
});

run("a stale setup lock with no owner does not block sign-up, a fresh one does", async () => {
  const a = await A();
  const db = mongoose.connection.db!;
  await db.collection("users").deleteMany({});
  await db.collection("metas").deleteMany({});
  await db.collection("metas").insertOne({ _id: "first-owner" } as never); // as left behind by an older build: no timestamp
  await a.startSignup("Owner", "stale@example.com", "a-long-password");
  expect((await a.finishSignup("stale@example.com", last(), "a-long-password")).role).toBe("owner");

  await db.collection("users").deleteMany({}); // owner removed by hand, lock now fresh (just created above)
  await a.startSignup("Owner", "fresh@example.com", "a-long-password");
  await expect(a.finishSignup("fresh@example.com", last(), "a-long-password")).rejects.toMatchObject({ status: 403 });
});

run("reset: unknown email sends nothing, wrong code fails, right code changes the password and signs everyone out", async () => {
  const a = await A();
  const { SessionModel, UserModel } = await import("./models");
  await UserModel.deleteMany({ email: "one@example.com" });
  await UserModel.create({ _id: "reset-user", name: "R", email: "one@example.com", passwordHash: await (await import("./password")).hashPassword("a-long-password"), role: "owner" });
  const before = sent.length;
  const none = await a.startReset("nobody@example.com");
  expect(none.send).toBeUndefined();
  expect(sent.length).toBe(before);
  // The mail is sent after the answer, so a known email is not slower than an unknown one by the length of an SMTP round trip.
  const known = await a.startReset("one@example.com");
  expect(sent.length).toBe(before);
  await known.send!();
  const bind = known.bind;
  const code = last();
  const u = (await UserModel.findOne({ email: "one@example.com" }))!;
  await SessionModel.create({ _id: "s1", userId: u._id, expiresAt: new Date(Date.now() + 1e6) });
  await expect(a.finishReset("one@example.com", code, "brand-new-password", undefined)).rejects.toMatchObject({ status: 400 }); // no cookie
  await expect(a.finishReset("one@example.com", "000000", "brand-new-password", bind)).rejects.toMatchObject({ status: 400 });
  expect((await a.finishReset("one@example.com", code, "brand-new-password", bind)).email).toBe("one@example.com");
  expect(await SessionModel.countDocuments({ userId: u._id })).toBe(0);
  await expect(a.startLogin("one@example.com", "a-long-password")).rejects.toMatchObject({ status: 401 });
  expect(await a.startLogin("one@example.com", "brand-new-password")).toMatchObject({ otp: true }); // old trusted devices were forgotten
  await expect(a.finishReset("one@example.com", code, "x-another-password", bind)).rejects.toMatchObject({ status: 400 }); // code is single use
});

run("reset: a stranger cannot replace a waiting code, the owner can ask again, and a code works only once even in parallel", async () => {
  const a = await A();
  const email = "one@example.com";
  const mine = await a.startReset(email);
  await mine.send!();
  const first = last();
  const stranger = await a.startReset(email); // different browser: no cookie
  expect(stranger.send).toBeUndefined(); // nothing is sent and nothing is replaced
  expect(stranger.bind).not.toBe(mine.bind);
  const again = await a.startReset(email, mine.bind); // the same browser asks again
  expect(again.bind).toBe(mine.bind);
  await again.send!();
  const second = last();
  expect(second).not.toBe(first);
  const results = await Promise.allSettled([a.finishReset(email, second, "brand-new-password", mine.bind), a.finishReset(email, second, "brand-new-password", mine.bind)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
});

run("re-issuing a code does not give back the wrong guesses already used", async () => {
  const a = await A();
  const first = (await a.startLogin("one@example.com", "brand-new-password")) as { bind: string };
  for (let i = 0; i < 3; i++) await expect(a.finishLogin("one@example.com", "999999", first.bind)).rejects.toMatchObject({ status: 400 });
  const again = (await a.startLogin("one@example.com", "brand-new-password")) as { bind: string }; // a fresh code is emailed
  const good = last();
  for (let i = 0; i < 2; i++) await expect(a.finishLogin("one@example.com", "999999", again.bind)).rejects.toMatchObject({ status: 400 });
  // five wrong tries in total across both codes: the right one is now refused too
  await expect(a.finishLogin("one@example.com", good, again.bind)).rejects.toMatchObject({ status: 400 });
});

run("failure counters: only recorded failures block, and a trusted device is recognised", async () => {
  const a = await A();
  for (let i = 0; i < 5; i++) await a.assertUnder("f:k", 3); // asking never counts
  for (let i = 0; i < 3; i++) await a.recordFailure("f:k", 60);
  await expect(a.assertUnder("f:k", 3)).rejects.toMatchObject({ status: 429 });
  await a.assertUnder("f:other", 3); // another key is untouched

  const { UserModel } = await import("./models");
  const u = (await UserModel.findOne({ email: "one@example.com" }))!;
  const token = await a.trustDevice(u._id);
  expect(await a.isTrustedDevice("one@example.com", token)).toBe(true);
  expect(await a.isTrustedDevice("one@example.com", "forged")).toBe(false);
  expect(await a.isTrustedDevice("nobody@example.com", token)).toBe(false);
});

run("only a wrong code from the browser that asked counts as a failure, so a stranger cannot fill the owner's ceiling", async () => {
  const a = await A();
  const { bind } = (await a.startLogin("one@example.com", "brand-new-password")) as { bind: string };
  expect(await a.finishLogin("one@example.com", "999999", "someone-elses-cookie").catch((e) => e)).not.toBe(a.WRONG_CODE); // no matching cookie
  expect(await a.finishLogin("one@example.com", "999999", undefined).catch((e) => e)).not.toBe(a.WRONG_CODE);
  expect(await a.finishLogin("one@example.com", "999999", bind).catch((e) => e)).toBe(a.WRONG_CODE); // the real browser, wrong code
});

run("one browser stays trusted for everyone who signs in on it, so a second person does not make the first need a code again", async () => {
  const a = await A(), { UserModel } = await import("./models");
  const first = (await UserModel.findOne({ email: "one@example.com" }))!;
  await UserModel.create({ _id: "second-person", name: "Second", email: "second@example.com", passwordHash: "x", role: "warehouse", warehouseIds: [], active: true });
  const browser = await a.trustDevice(first._id); // the admin passes a code on this browser
  const again = await a.trustDevice("second-person", browser); // a salesman signs in on the same browser
  expect(again).toBe(browser); // the browser keeps its one tag instead of getting a new one
  expect(await a.isTrustedDevice("one@example.com", browser)).toBe(true); // the admin is still recognised
  expect(await a.isTrustedDevice("second@example.com", browser)).toBe(true);
  expect(await a.trustDevice(first._id, "short")).not.toBe("short"); // a made-up tag is never kept
  expect((await UserModel.findById(first._id).lean())!.trustedDevices.length).toBeLessThanOrEqual(5);
});
