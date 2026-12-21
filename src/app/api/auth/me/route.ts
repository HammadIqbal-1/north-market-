import { route } from "@/server/api";
import { rememberRole } from "@/server/session";

// Also refreshes the role hint cookie, so a role changed by an owner shows up on the next reload.
export const GET = route(async (_req, me) => {
  await rememberRole(me.role);
  return Response.json({ user: me });
});
