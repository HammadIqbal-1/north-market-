import { route } from "@/server/api";
import { listInvites } from "@/server/services/invites";

export const GET = route(async (_req, me) => Response.json({ invites: await listInvites(me) }), { roles: ["owner"] });
