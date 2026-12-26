// Test-only helpers: a real user + real session row in northstock_test, with next/headers cookies() faked,
// so route tests go through the real route() -> requireUser() chain (401/403 included).
import { createHash, randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { SessionModel, UserModel } from "./models";
import type { Role } from "@/types/inventory";

let token: string | undefined;

export const headersMock = {
  cookies: async () => ({ get: (n: string) => (n === "ns_session" && token ? { value: token } : undefined), set() {}, delete() {} }),
};
/** route() calls connectDb(); tests already hold a connection to northstock_test, never open the real one. */
export const mongoMock = { connectDb: async () => mongoose };

export async function makeUser(role: Role, warehouseIds: string[] = [], name: string = role) {
  const id = randomUUID();
  await UserModel.create({ _id: id, name, email: `${id}@example.com`, passwordHash: "x", role, warehouseIds, active: true });
  return id;
}
/** null = no cookie at all; a string starting with "forged:" = a cookie no session row backs. */
export async function signInAs(userId: string | null | `forged:${string}`) {
  if (userId === null) { token = undefined; return; }
  if (userId.startsWith("forged:")) { token = userId; return; }
  token = randomBytes(32).toString("base64url");
  await SessionModel.create({ _id: createHash("sha256").update(token).digest("hex"), userId, expiresAt: new Date(Date.now() + 3600_000) });
}
export const req = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", host: "localhost", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
export const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) });

/** Empty northstock_test. `full` drops collections and rebuilds indexes (once per file); otherwise only rows go, which is much faster. */
export async function resetDb(full = false) {
  const cols = await mongoose.connection.db!.collections();
  if (!full) { await Promise.all(cols.map((c) => c.deleteMany({}))); return; }
  for (const c of cols) await c.drop();
  await Promise.all(Object.values(mongoose.models).map((m) => m.createIndexes()));
}
