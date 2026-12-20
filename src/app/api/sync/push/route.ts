import { limitUser, readJson, route } from "@/server/api";
import { pushBodySchema } from "@/lib/validation/sync";
import { pushBatch } from "@/server/services/sync";

// Any signed-in user may push; what each command may do is decided per item in applyCommand (role + warehouse).
export const POST = route(async (req, me) => {
  await limitUser(me, "sync", 120, 60);
  return Response.json(await pushBatch(me, pushBodySchema.parse(await readJson(req, 1_000_000))));
});
