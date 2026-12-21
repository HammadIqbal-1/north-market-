import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { AuthError } from "./auth";
import { SessionModel, UserModel } from "./models";
import type { Role } from "@/types/inventory";

const SESSION = "ns_session", DEVICE = "ns_device", PENDING = "ns_pending", ROLE = "ns_role";
const DAYS = 30;
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const cookie = (maxAgeDays: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: maxAgeDays * 86400 });

export interface Me { id: string; name: string; email: string; role: Role; warehouseIds: string[] }

/** Display hint only: lets the server draw the right menu on the first paint of a reload. It grants nothing; every API still checks the real session. */
export async function rememberRole(role: Role) {
  (await cookies()).set(ROLE, role, cookie(DAYS));
}

export async function startSession(userId: string, deviceToken?: string) {
  const token = randomBytes(32).toString("base64url");
  await SessionModel.create({ _id: sha(token), userId, expiresAt: new Date(Date.now() + DAYS * 86400_000) });
  const jar = await cookies();
  jar.set(SESSION, token, cookie(DAYS));
  if (deviceToken) jar.set(DEVICE, deviceToken, cookie(365));
  const u = await UserModel.findById(userId, { role: 1 });
  if (u) jar.set(ROLE, u.role, cookie(DAYS));
}

export async function endSession() {
  const jar = await cookies();
  const t = jar.get(SESSION)?.value;
  if (t) await SessionModel.deleteOne({ _id: sha(t) });
  jar.delete(SESSION);
  jar.delete(ROLE);
}

/** Short-lived cookie that ties the emailed-code step to the browser that entered the right password. */
export async function setPending(token: string) {
  (await cookies()).set(PENDING, token, { ...cookie(0), maxAge: 600 });
}
export const pendingToken = async () => (await cookies()).get(PENDING)?.value;
export async function clearPending() {
  (await cookies()).delete(PENDING);
}

export async function deviceToken() {
  return (await cookies()).get(DEVICE)?.value;
}

export async function currentUser(): Promise<Me | null> {
  const t = (await cookies()).get(SESSION)?.value;
  if (!t) return null;
  const s = await SessionModel.findOne({ _id: sha(t), expiresAt: { $gt: new Date() } });
  const u = s && (await UserModel.findOne({ _id: s.userId, active: true }));
  return u ? { id: u._id, name: u.name, email: u.email, role: u.role, warehouseIds: u.warehouseIds } : null;
}

/** Owners may use every warehouse; everyone else only the ones on their account. */
export const canUseWarehouse = (me: Pick<Me, "role" | "warehouseIds">, warehouseId: string) => me.role === "owner" || me.warehouseIds.includes(warehouseId);

/** The guard every protected route calls first. 401 = not signed in, 403 = wrong role or warehouse. */
export async function requireUser(opts: { roles?: Role[]; warehouseId?: string } = {}) {
  const me = await currentUser();
  if (!me) throw new AuthError(401, "Sign in required.");
  if (opts.roles && !opts.roles.includes(me.role)) throw new AuthError(403, "Not allowed.");
  if (opts.warehouseId && !canUseWarehouse(me, opts.warehouseId)) throw new AuthError(403, "Not allowed for this warehouse.");
  return me;
}
