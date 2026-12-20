import { randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import type { InviteWire } from "@/lib/validation/users-api";
import { AuthError, BAD_CODE, WRONG_CODE } from "../auth";
import { audit, nextSeq } from "../ledger-base";
import { InviteModel, UserModel, WarehouseModel } from "../models";
import { hmac } from "../otp";
import { hashPassword } from "../password";
import type { Me } from "../session";

const DAYS = 7, MAX_TRIES = 5;
const ownerOnly = (me: Me) => { if (me.role !== "owner") throw new AuthError(403, "Not allowed."); };
const bad = (m: string) => new AuthError(400, m);
const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
const hash = (email: string, code: string) => hmac(`invite:${email}:${code}`);
const expiry = () => new Date(Date.now() + DAYS * 86_400_000);
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

type InviteDoc = { _id: string; email: string; name: string; jobTitle?: string; role: "owner" | "warehouse"; warehouseIds: string[]; expiresAt: Date; createdAt: Date };
/** The one shape an invite leaves the server in: never the code or its hash. */
const toWire = (i: InviteDoc) => ({ id: i._id, email: i.email, name: i.name, jobTitle: i.jobTitle ?? "", role: i.role, warehouseIds: i.warehouseIds, invitedAt: i.createdAt.getTime(), expiresAt: i.expiresAt.getTime(), expired: i.expiresAt.getTime() <= Date.now() });

async function checkWarehouses(role: "owner" | "warehouse", ids: string[]) {
  if (role === "owner") return [];
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw bad("Choose at least one warehouse for this user.");
  if ((await WarehouseModel.countDocuments({ _id: { $in: unique } })) !== unique.length) throw bad("One of the chosen warehouses does not exist.");
  return unique;
}

/** Saves an invite and returns the plain code once, for the caller to email. No account exists until the person enters it. */
export async function createInvite(me: Me, input: InviteWire) {
  ownerOnly(me);
  const warehouseIds = await checkWarehouses(input.role, input.warehouseIds);
  if (await UserModel.exists({ email: input.email })) throw new AuthError(409, "That email already has an account.");
  const code = newCode(), id = randomUUID();
  try {
    await InviteModel.create({ _id: id, email: input.email, name: input.name, jobTitle: input.jobTitle, role: input.role, warehouseIds, invitedBy: me.id, invitedByName: me.name, codeHash: hash(input.email, code), expiresAt: expiry() });
  } catch (e) {
    if ((e as { code?: number })?.code === 11000) throw new AuthError(409, "That email is already invited. Resend the invite instead.");
    throw e;
  }
  await audit(null, me.id, "invite.create", "invite", id, { role: input.role, warehouseIds });
  return { invite: toWire((await InviteModel.findById(id).lean<InviteDoc>())!), code };
}

export async function listInvites(me: Me) {
  ownerOnly(me);
  return (await InviteModel.find({ status: "pending" }).sort({ createdAt: -1 }).lean<InviteDoc[]>()).map(toWire);
}

/** A fresh code and a fresh week. Wrong guesses start again from zero, and the old code stops working. */
export async function resendInvite(me: Me, id: string) {
  ownerOnly(me);
  const cur = await InviteModel.findOne({ _id: id, status: "pending" }).lean<InviteDoc>();
  if (!cur) throw new AuthError(404, "That invite is no longer waiting.");
  const code = newCode();
  await InviteModel.updateOne({ _id: id, status: "pending" }, { $set: { codeHash: hash(cur.email, code), attempts: 0, expiresAt: expiry() } });
  await audit(null, me.id, "invite.resend", "invite", id, {});
  return { invite: toWire((await InviteModel.findById(id).lean<InviteDoc>())!), code };
}

export async function cancelInvite(me: Me, id: string) {
  ownerOnly(me);
  const r = await InviteModel.updateOne({ _id: id, status: "pending" }, { $set: { status: "cancelled" } });
  if (r.modifiedCount !== 1) throw new AuthError(404, "That invite is no longer waiting.");
  await audit(null, me.id, "invite.cancel", "invite", id, {});
}

/**
 * The person's side. Every refusal for an unknown, expired, cancelled or locked invite is the same BAD_CODE as a wrong code, so this
 * never tells a stranger whether an email was invited. The try is counted before the code is compared, so parallel guesses cannot beat the limit.
 */
export async function acceptInvite(email: string, code: string, password: string) {
  const inv = await InviteModel.findOneAndUpdate({ email, status: "pending", expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_TRIES } }, { $inc: { attempts: 1 } }, { returnDocument: "after" }).lean<InviteDoc & { codeHash: string; invitedBy: string; invitedByName: string }>();
  if (!inv) throw BAD_CODE;
  if (!same(inv.codeHash, hash(email, code))) throw WRONG_CODE;
  const passwordHash = await hashPassword(password);
  const s = await mongoose.startSession();
  try {
    let user!: { id: string; name: string; email: string; role: "owner" | "warehouse"; warehouseIds: string[]; jobTitle: string; invitedBy: string; invitedByName: string; invitedAt: number; joinedAt: number };
    await s.withTransaction(async () => {
      const done = await InviteModel.updateOne({ _id: inv._id, status: "pending" }, { $set: { status: "accepted", acceptedAt: new Date(), userId: inv._id } }, { session: s });
      if (done.modifiedCount !== 1) throw BAD_CODE; // someone else used this code first
      const now = new Date();
      try {
        await UserModel.create([{ _id: inv._id, name: inv.name, email, role: inv.role, warehouseIds: inv.warehouseIds, active: true, passwordHash, jobTitle: inv.jobTitle ?? "", invitedBy: inv.invitedBy, invitedByName: inv.invitedByName, invitedAt: inv.createdAt, joinedAt: now, seq: await nextSeq(s) }], { session: s });
      } catch (e) {
        if ((e as { code?: number })?.code === 11000) throw new AuthError(409, "That email already has an account.");
        throw e;
      }
      await audit(s, inv._id, "invite.accept", "user", inv._id, { role: inv.role });
      user = { id: inv._id, name: inv.name, email, role: inv.role, warehouseIds: inv.warehouseIds, jobTitle: inv.jobTitle ?? "", invitedBy: inv.invitedBy, invitedByName: inv.invitedByName, invitedAt: inv.createdAt.getTime(), joinedAt: now.getTime() };
    });
    const warehouses = (await WarehouseModel.find({ _id: { $in: inv.warehouseIds } }).lean<{ _id: string; name: string }[]>()).map((w) => ({ id: w._id, name: w.name }));
    return { user, warehouses };
  } finally {
    await s.endSession();
  }
}
