import mongoose from "mongoose";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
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
  await expect(a.finishSignup("one@example.com", "000000")).rejects.toMatchObject({ status: 400 });
  const owner = await a.finishSignup("one@example.com", last());
  expect(owner.role).toBe("owner");
  await expect(a.startSignup("Mallory", "evil@example.com", "another-long-pass")).rejects.toMatchObject({ status: 403 });
});

run("login: wrong password is 401, new device needs a code, trusted device skips it", async () => {
  const a = await A();
  await expect(a.startLogin("one@example.com", "wrong")).rejects.toMatchObject({ status: 401 });
  await expect(a.startLogin("nobody@example.com", "wrong")).rejects.toMatchObject({ status: 401 });
  expect(await a.startLogin("one@example.com", "a-long-password")).toEqual({ otp: true });
  const user = await a.finishLogin("one@example.com", last());
  const device = await a.trustDevice(user._id);
  expect(await a.startLogin("one@example.com", "a-long-password", device)).toHaveProperty("user");
  expect(await a.startLogin("one@example.com", "a-long-password", "forged-token")).toEqual({ otp: true });
});

run("a code stops working after 5 wrong tries, even if the 6th is correct", async () => {
  const a = await A();
  await a.startLogin("one@example.com", "a-long-password");
  const good = last();
  for (let i = 0; i < 5; i++) await expect(a.finishLogin("one@example.com", "999999")).rejects.toMatchObject({ status: 400 });
  await expect(a.finishLogin("one@example.com", good)).rejects.toMatchObject({ status: 400 });
});

run("rate limit trips after max hits", async () => {
  const a = await A();
  for (let i = 0; i < 3; i++) await a.limit("t:k", 3, 60);
  await expect(a.limit("t:k", 3, 60)).rejects.toMatchObject({ status: 429 });
});
