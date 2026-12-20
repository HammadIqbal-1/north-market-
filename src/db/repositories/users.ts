import { db } from "@/db/local-db";
import type { AppUser, Role } from "@/types/inventory";
import { cancelInviteOnServer, inviteUserOnServer, listInvitesOnServer, patchUserOnServer, resendInviteOnServer, type WireInvite, type WireUser } from "@/lib/api/admin";
import { pushOutbox } from "@/features/sync/engine";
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
 * Puts an account the server just verified onto this device and binds the device to that person.
 * The first time (or when someone else takes over a device with nothing left to send) every local table is cleared, so dummy
 * data from old builds and another person's records never carry over. A device that still holds unsent changes from someone
 * else refuses, rather than lose or leak them: they sign back in as that person to send them first.
 */
export async function adoptAccount(me: { id: string; name: string; email: string; role: AppUser["role"]; warehouseIds: string[]; jobTitle?: string; invitedByName?: string; joinedAt?: number }): Promise<AppUser> {
  const next: AppUser = { ...me, username: me.email, active: true, createdAt: Date.now() };
  return db.transaction("rw", db.tables, async () => {
    const bound = (await db.meta.get("boundUser"))?.value as string | undefined;
    if (bound !== me.id) {
      if (bound && (await db.outbox.count()) > 0) throw new ApiError("This device still has unsent changes from another account. Sign back in with that account so they can be sent first.");
      for (const t of db.tables) await t.clear();
      await db.meta.put({ key: "boundUser", value: me.id });
    }
    await db.users.put(next);
    return next;
  });
}
