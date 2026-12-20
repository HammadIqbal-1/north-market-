import type { Role } from "@/types/inventory";
import { send } from "./auth";

export interface WireUser { id: string; name: string; email: string; role: Role; warehouseIds: string[]; active: boolean; seq: number }

/** Owner-only, online-only: people are created and changed on the server, never queued offline. */
export const inviteUserOnServer = (body: { id: string; name: string; email: string; role: Role; warehouseIds: string[] }) => send<{ user: WireUser }>("POST", "/api/users", body);
export const patchUserOnServer = (id: string, patch: { name?: string; role?: Role; warehouseIds?: string[]; active?: boolean }) => send<{ user: WireUser }>("PATCH", `/api/users/${encodeURIComponent(id)}`, patch);
