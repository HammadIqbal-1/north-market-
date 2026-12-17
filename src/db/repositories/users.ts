import { db } from "@/db/local-db";
import type { AppUser } from "@/types/inventory";
import type { UserInput } from "@/lib/validation/user";
import { enqueue } from "./outbox";

/** A rule the owner can fix, e.g. a taken username or removing the last admin. The message is safe to show. */
export class UserError extends Error {}

const activeOwners = (users: AppUser[], exceptId?: string) => users.filter((u) => u.role === "owner" && u.active && u.id !== exceptId).length;

export const saveUser = (input: UserInput, id?: string): Promise<AppUser> =>
  db.transaction("rw", db.users, db.warehouses, db.outbox, async () => {
    const all = await db.users.toArray();
    const current = id ? all.find((u) => u.id === id) : undefined;
    if (id && !current) throw new UserError("That account isn't on this device.");
    if (all.some((u) => u.id !== id && u.username === input.username)) throw new UserError("That username is already taken.");
    if (input.role === "warehouse") {
      if (input.warehouseIds.length === 0) throw new UserError("Choose at least one warehouse for this user.");
      const known = new Set((await db.warehouses.toArray()).map((w) => w.id));
      if (input.warehouseIds.some((w) => !known.has(w))) throw new UserError("One of the chosen warehouses no longer exists.");
    }
    if (current?.role === "owner" && current.active && input.role !== "owner" && activeOwners(all, current.id) === 0) throw new UserError("There must always be an active admin.");
    const next: AppUser = {
      id: current?.id ?? crypto.randomUUID(), name: input.name, username: input.username, role: input.role,
      warehouseIds: input.role === "owner" ? [] : input.warehouseIds, active: current?.active ?? true, createdAt: current?.createdAt ?? Date.now(),
    };
    await db.users.put(next);
    await enqueue("user", next);
    return next;
  });

/** Disable or re-enable. Accounts are never deleted: bills and stock changes keep pointing at them. */
export const setUserActive = (id: string, active: boolean, actingUserId: string): Promise<AppUser> =>
  db.transaction("rw", db.users, db.outbox, async () => {
    const all = await db.users.toArray();
    const u = all.find((x) => x.id === id);
    if (!u) throw new UserError("That account isn't on this device.");
    if (!active) {
      if (id === actingUserId) throw new UserError("You can't disable your own account.");
      if (u.role === "owner" && activeOwners(all, id) === 0) throw new UserError("There must always be an active admin.");
    }
    const next = { ...u, active };
    await db.users.put(next);
    await enqueue("user", next);
    return next;
  });

const DEMO_IDS = new Set(["owner-1", "owner-2", "user-wh1", "user-wh2"]);

/** Puts an account the server just verified onto this device. Leftover dev sample data from older builds is cleared first, but only while nothing real is here. */
export async function adoptAccount(me: { id: string; name: string; email: string; role: AppUser["role"]; warehouseIds: string[] }): Promise<AppUser> {
  if ((await db.users.toArray()).every((u) => DEMO_IDS.has(u.id))) {
    await db.transaction("rw", db.tables, async () => { for (const t of db.tables) await t.clear(); });
  }
  const next: AppUser = { ...me, username: me.email, active: true, createdAt: Date.now() };
  await db.users.put(next);
  return next;
}
