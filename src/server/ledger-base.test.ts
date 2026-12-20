import mongoose from "mongoose";
import { afterAll, beforeAll, expect, test } from "vitest";

try { process.loadEnvFile(".env.local"); } catch { /* CI without secrets: tests below skip */ }
const run = process.env.MONGODB_URI ? test : test.skip;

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

run("nextSeq never repeats, even when called in parallel", async () => {
  const { nextSeq } = await import("./ledger-base");
  const seqs = await Promise.all(Array.from({ length: 20 }, () => nextSeq(null)));
  expect(new Set(seqs).size).toBe(20);
  expect(Math.min(...seqs)).toBeGreaterThan(0);
});

run("audit writes who, what and when", async () => {
  const { audit } = await import("./ledger-base");
  const { AuditLogModel } = await import("./models");
  await audit(null, "owner-1", "product.price", "product", "p-1", { from: 5, to: 6 });
  const row = await AuditLogModel.findOne({ entityId: "p-1" }).lean();
  expect(row).toMatchObject({ actorId: "owner-1", action: "product.price", entityType: "product", meta: { from: 5, to: 6 } });
  expect(row?.at).toBeInstanceOf(Date);
});
