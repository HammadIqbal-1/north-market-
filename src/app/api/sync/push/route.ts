import { after } from "next/server";
import { limitUser, readJson, route } from "@/server/api";
import { pushBodySchema } from "@/lib/validation/sync";
import { notifyAdmins } from "@/server/services/refund-mail";
import { pushBatch } from "@/server/services/sync";

// Any signed-in user may push; what each command may do is decided per item in applyCommand (role + warehouse).
export const POST = route(async (req, me) => {
  await limitUser(me, "sync", 120, 60);
  const { results, requested } = await pushBatch(me, pushBodySchema.parse(await readJson(req, 1_000_000)));
  if (requested.length) after(() => notifyAdmins(me, requested, process.env.APP_URL).catch((e) => console.error("refund mail failed", e instanceof Error ? e.message : "unknown")));
  return Response.json({ results });
});
