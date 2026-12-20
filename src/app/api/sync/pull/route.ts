import { z } from "zod";
import { limitUser, route } from "@/server/api";
import { pull } from "@/server/services/sync";

const query = z.object({ cursor: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER) });

export const GET = route(async (req, me) => {
  await limitUser(me, "sync", 120, 60);
  const { cursor } = query.parse({ cursor: new URL(req.url).searchParams.get("cursor") ?? "0" });
  return Response.json(await pull(me, cursor));
});
