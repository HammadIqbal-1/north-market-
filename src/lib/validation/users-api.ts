import { z } from "zod";

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(60);
const warehouseIds = z.array(id).max(20);

/** Owner invites someone. No password here: the person sets their own when they enter the emailed code. */
export const inviteWire = z.object({ name, email: z.email().max(120).toLowerCase(), role: z.enum(["owner", "warehouse"]), warehouseIds, jobTitle: z.string().trim().max(60).default("") }).strict();

export const userPatchWire = z.object({
  name: name.optional(), role: z.enum(["owner", "warehouse"]).optional(), warehouseIds: warehouseIds.optional(), active: z.boolean().optional(),
}).strict().refine((p) => Object.keys(p).length > 0, "Nothing to change");

export type InviteWire = z.infer<typeof inviteWire>;
export type UserPatch = z.infer<typeof userPatchWire>;
