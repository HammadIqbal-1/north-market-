import { limitUser, readJson, route } from "@/server/api";
import { userPatchWire } from "@/lib/validation/users-api";
import { updateUser } from "@/server/services/users";

export const PATCH = route(async (req, me, params) => {
  await limitUser(me, "write", 60, 60);
  return Response.json({ user: await updateUser(me, params.id, userPatchWire.parse(await readJson(req))) });
}, { roles: ["owner"] });
