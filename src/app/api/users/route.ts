import { limitUser, readJson, route } from "@/server/api";
import { inviteWire } from "@/lib/validation/users-api";
import { inviteUser, listUsers } from "@/server/services/users";

export const GET = route(async (_req, me) => Response.json({ users: await listUsers(me) }), { roles: ["owner"] });

export const POST = route(async (req, me) => {
  await limitUser(me, "write", 60, 60);
  return Response.json({ user: await inviteUser(me, inviteWire.parse(await readJson(req))) }, { status: 201 });
}, { roles: ["owner"] });
