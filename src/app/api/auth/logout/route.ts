import { route } from "@/server/api";
import { endSession } from "@/server/session";

export const POST = route(async () => {
  await endSession();
  return Response.json({ ok: true });
});
