import mongoose from "mongoose";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { req } from "./test-session";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
vi.mock("next/headers", async () => (await import("./test-session")).headersMock);
vi.mock("@/server/mongo", async () => (await import("./test-session")).mongoMock);

const run = process.env.MONGODB_URI ? test : test.skip;
const ROUTES = ["register", "login", "verify", "reset", "reset/confirm"];

beforeAll(async () => { if (process.env.MONGODB_URI) await mongoose.connect(process.env.MONGODB_URI, { dbName: "northstock_test" }); });
afterAll(async () => { if (process.env.MONGODB_URI) await mongoose.disconnect(); });

run("every public auth route refuses a huge body with 413 before doing anything else", async () => {
  for (const r of ROUTES) {
    const { POST } = await import(`@/app/api/auth/${r}/route`);
    const res = await POST(req("POST", `/api/auth/${r}`, JSON.stringify({ email: "a@example.com", password: "x".repeat(60_000) })));
    expect(res.status, r).toBe(413);
  }
});
