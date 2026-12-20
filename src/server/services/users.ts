import mongoose from "mongoose";
import type { UserPatch } from "@/lib/validation/users-api";
import { AuthError } from "../auth";
import { audit, nextSeq } from "../ledger-base";
import { MetaModel, SessionModel, UserModel, WarehouseModel } from "../models";
import type { Me } from "../session";

const ownerOnly = (me: Me) => { if (me.role !== "owner") throw new AuthError(403, "Not allowed."); };
const bad = (m: string) => new AuthError(400, m);

type UserDoc = { _id: string; name: string; email: string; role: "owner" | "warehouse"; warehouseIds: string[]; active: boolean; seq?: number; jobTitle?: string; invitedByName?: string; invitedAt?: Date; joinedAt?: Date };
/** The one place a user leaves the server: never passwordHash or trustedDevices. */
export const toWireUser = (u: UserDoc) => ({ id: u._id, name: u.name, email: u.email, role: u.role, warehouseIds: u.warehouseIds, active: u.active, seq: u.seq ?? 0, jobTitle: u.jobTitle ?? "", invitedByName: u.invitedByName, invitedAt: u.invitedAt?.getTime(), joinedAt: u.joinedAt?.getTime() });

export async function listUsers(me: Me) {
  ownerOnly(me);
  return (await UserModel.find().sort({ name: 1 }).lean<UserDoc[]>()).map(toWireUser);
}

async function checkWarehouses(ids: string[], session: mongoose.ClientSession | null) {
  if (ids.length === 0) throw bad("Choose at least one warehouse for this user.");
  if ((await WarehouseModel.countDocuments({ _id: { $in: ids } }).session(session)) !== new Set(ids).size) throw bad("One of the chosen warehouses does not exist.");
}

export async function updateUser(me: Me, id: string, patch: UserPatch) {
  ownerOnly(me);
  const s = await mongoose.startSession();
  try {
    let out!: ReturnType<typeof toWireUser>;
    await s.withTransaction(async () => {
      // Every owner change writes this one row, so two owners demoting each other at once conflict and one retries on fresh data.
      await MetaModel.updateOne({ _id: "owners-lock" }, { $set: { at: new Date() } }, { upsert: true, session: s });
      const cur = await UserModel.findById(id).session(s).lean<UserDoc>();
      if (!cur) throw new AuthError(404, "User not found.");
      const role = patch.role ?? cur.role, active = patch.active ?? cur.active;
      const warehouseIds = role === "owner" ? [] : [...new Set(patch.warehouseIds ?? cur.warehouseIds)];
      if (role === "warehouse") await checkWarehouses(warehouseIds, s);
      if (id === me.id && !active) throw bad("You can't disable your own account.");
      if (cur.role === "owner" && cur.active && !(role === "owner" && active) && (await UserModel.countDocuments({ role: "owner", active: true, _id: { $ne: id } }).session(s)) === 0) throw bad("There must always be an active admin.");
      const accessChanged = role !== cur.role || active !== cur.active || warehouseIds.join() !== cur.warehouseIds.join();
      await UserModel.updateOne({ _id: id }, { $set: { name: patch.name ?? cur.name, role, active, warehouseIds, seq: await nextSeq(s) } }, { session: s });
      if (accessChanged) await SessionModel.deleteMany({ userId: id }, { session: s }); // takes effect on their next request
      await audit(s, me.id, "user.update", "user", id, patch);
      out = toWireUser((await UserModel.findById(id).session(s).lean<UserDoc>())!);
    });
    return out;
  } finally {
    await s.endSession();
  }
}
