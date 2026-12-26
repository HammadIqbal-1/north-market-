import { z } from "zod";
import { limitUser, readJson, route } from "@/server/api";
import { decideReturn } from "@/server/services/ledger";

const body = z.object({ decision: z.enum(["approve", "reject"]), note: z.string().trim().max(300).optional() }).strict();

export const POST = route(async (req, me, params) => {
  await limitUser(me, "write", 60, 60);
  const { decision, note } = body.parse(await readJson(req, 2_000));
  await decideReturn(me, params.id, decision, note);
  return Response.json({ ok: true });
}, { roles: ["owner"] });
