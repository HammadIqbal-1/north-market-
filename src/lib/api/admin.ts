import type { Role } from "@/types/inventory";
import { send } from "./auth";

export interface WireUser { id: string; name: string; email: string; role: Role; warehouseIds: string[]; active: boolean; seq: number; jobTitle?: string; invitedByName?: string; joinedAt?: number }
/** Someone invited who has not joined yet. The code itself never comes back: it only goes to their inbox. */
export interface WireInvite { id: string; name: string; email: string; jobTitle: string; role: Role; warehouseIds: string[]; invitedAt: number; expiresAt: number; expired: boolean }

/** Owner-only, online-only: people are invited and changed on the server, never queued offline. */
export const inviteUserOnServer = (body: { name: string; email: string; role: Role; warehouseIds: string[]; jobTitle: string }) => send<{ invite: WireInvite }>("POST", "/api/users", body);
export const listInvitesOnServer = () => send<{ invites: WireInvite[] }>("GET", "/api/invites", undefined);
export const resendInviteOnServer = (id: string) => send<{ invite: WireInvite }>("POST", `/api/invites/${encodeURIComponent(id)}`, {});
export const cancelInviteOnServer = (id: string) => send<{ ok: true }>("DELETE", `/api/invites/${encodeURIComponent(id)}`, undefined);
export const decideReturnOnServer = (id: string, decision: "approve" | "reject", note?: string) => send<{ ok: true }>("POST", `/api/returns/${encodeURIComponent(id)}`, { decision, ...(note ? { note } : {}) });
export const patchUserOnServer = (id: string, patch: { name?: string; role?: Role; warehouseIds?: string[]; active?: boolean }) => send<{ user: WireUser }>("PATCH", `/api/users/${encodeURIComponent(id)}`, patch);
