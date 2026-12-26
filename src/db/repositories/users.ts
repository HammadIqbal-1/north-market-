import { db } from "@/db/local-db";
import { SEEN_PREFIX } from "./returns";
import type { AppUser, Role, SyncState } from "@/types/inventory";
import { cancelInviteOnServer, inviteUserOnServer, listInvitesOnServer, patchUserOnServer, resendInviteOnServer, type WireInvite, type WireUser } from "@/lib/api/admin";
import { dirtyStock, pushOutbox, restartPull } from "@/features/sync/engine";
import { ApiError } from "@/lib/api/auth";

const toLocal = (u: WireUser, createdAt = Date.now()): AppUser =>
  ({ id: u.id, name: u.name, username: u.email, email: u.email, role: u.role, warehouseIds: u.warehouseIds, active: u.active, createdAt, jobTitle: u.jobTitle, invitedByName: u.invitedByName, joinedAt: u.joinedAt });

/** Admin invites someone. Needs the server (it checks every rule) and emails them a code. No account exists until they enter it. */
export async function inviteUser(input: { name: string; email: string; role: Role; warehouseIds: string[]; jobTitle: string }): Promise<WireInvite> {
  await pushOutbox(); // a warehouse added a moment ago must be on the server before someone can be assigned to it
  return (await inviteUserOnServer(input)).invite;
}
export const listInvites = async () => (await listInvitesOnServer()).invites;
export const resendInvite = async (id: string) => (await resendInviteOnServer(id)).invite;
export const cancelInvite = async (id: string) => void (await cancelInviteOnServer(id));

/** Rename, change role or warehouses, or switch an account off and on. The server refuses anything unsafe (last admin, yourself). */
export async function editUser(id: string, patch: { name?: string; role?: Role; warehouseIds?: string[]; active?: boolean }): Promise<AppUser> {
  if (patch.warehouseIds) await pushOutbox();
  const { user } = await patchUserOnServer(id, patch);
  const next = toLocal(user, (await db.users.get(id))?.createdAt);
  await db.users.put(next);
  return next;
}

/**
 * A demotion zeroes the local cost, but an unsent product change still holds the real one in the outbox. Put it back, so
 * that a later save can't send the zero.
 */
async function restoreUnsentCosts() {
  for (const i of (await db.outbox.toArray()).sort((a, b) => a.createdAt - b.createdAt))
    if (i.kind === "product" && (!i.changed || i.changed.includes("purchasePrice"))) await db.products.update(i.payload.id, { purchasePrice: i.payload.purchasePrice });
}

/**
 * Same person, different role or warehouses. A pull only sends rows newer than the cursor, so the cursor goes and the next pull
 * starts over. What a salesman may not see (the same rules as the server's pull) is removed now. The outbox, and every row or
 * balance still waiting to be sent, is left alone.
 */
async function refreshAccess(me: { id: string; role: Role; warehouseIds: string[] }) {
  await restartPull();
  if (me.role === "owner") return restoreUnsentCosts();
  const mine = (warehouseId: string) => me.warehouseIds.includes(warehouseId);
  const sent = (row: { sync: SyncState }) => row.sync === "synced";
  const unsent = dirtyStock(await db.outbox.toArray());
  await db.stock.filter((s) => !mine(s.warehouseId) && !unsent.has(`${s.productId}|${s.warehouseId}`)).delete();
  await db.movements.filter(sent).delete();
  await db.bills.filter((b) => sent(b) && (b.kind !== "sale" || b.createdBy !== me.id || !mine(b.warehouseId))).delete();
  const ownBills = new Set((await db.bills.filter((b) => b.createdBy === me.id).toArray()).map((b) => b.id));
  await db.returns.filter((r) => sent(r) && (!mine(r.warehouseId) || (r.createdBy !== me.id && !ownBills.has(r.billId)))).delete();
  await db.transfers.filter((t) => sent(t) && !(mine(t.destinationId) && (t.status === "dispatched" || t.status === "received"))).delete();
  await db.users.where("id").notEqual(me.id).delete();
  const queued = new Set((await db.outbox.toArray()).flatMap((i) => (i.kind === "warehouse" ? [i.payload.id] : [])));
  await db.warehouses.filter((w) => !mine(w.id) && !queued.has(w.id)).delete();
  await db.products.toCollection().modify({ purchasePrice: 0 });
}

/**
 * Puts an account the server just verified onto this device and binds the device to that person.
 * The first time (or when someone else takes over a device with nothing left to send) every local table is cleared, so dummy
 * data from old builds and another person's records never carry over. A device that still holds unsent changes from someone
 * else refuses, rather than lose or leak them: they sign back in as that person to send them first.
 * The same person with a new role or warehouses gets a refresh (see refreshAccess).
 */
export async function adoptAccount(me: { id: string; name: string; email: string; role: AppUser["role"]; warehouseIds: string[]; jobTitle?: string; invitedByName?: string; joinedAt?: number }): Promise<AppUser> {
  const next: AppUser = { ...me, username: me.email, active: true, createdAt: Date.now() };
  // The prefix is the version of the visibility rules: raise it when a salesman may see less, so old devices clean up once.
  const access = `v2:${me.role}:${[...me.warehouseIds].sort().join()}`;
  return db.transaction("rw", db.tables, async () => {
    const bound = (await db.meta.get("boundUser"))?.value as string | undefined;
    if (bound !== me.id) {
      if (bound && (await db.outbox.count()) > 0) throw new ApiError("This device still has unsent changes from another account. Sign back in with that account so they can be sent first.");
      // Read marks are only a timestamp per person; losing them would show old notifications as new again.
      const read = await db.meta.where("key").startsWith(SEEN_PREFIX).toArray();
      for (const t of db.tables) await t.clear();
      await db.meta.bulkPut(read);
      await db.meta.put({ key: "boundUser", value: me.id });
      await restartPull();
    } else if ((await db.meta.get("access"))?.value !== access) await refreshAccess(me); // also once on devices from before this stamp
    await db.meta.put({ key: "access", value: access });
    await db.users.put(next);
    return next;
  });
}

/** Everyone this device knows about, for showing names. */
export const listUsers = (): Promise<AppUser[]> => db.users.toArray();
