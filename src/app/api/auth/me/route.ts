import { route } from "@/server/api";
import { requireUser } from "@/server/session";

export const GET = route(async () => Response.json({ user: await requireUser() }));
