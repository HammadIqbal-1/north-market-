import { route } from "@/server/api";

export const GET = route(async (_req, me) => Response.json({ user: me }));
