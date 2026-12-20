import { z } from "zod";
import { publicRoute, readJson } from "@/server/api";
import { assertUnder, WRONG_CODE, limit, recordFailure, trustDevice } from "@/server/auth";
import { clientIp } from "@/server/ip";
import { deviceToken, startSession } from "@/server/session";
import { acceptInvite } from "@/server/services/invites";

const body = z.object({ email: z.email().toLowerCase(), code: z.string().regex(/^\d{6}$/), password: z.string().min(10).max(200) });

/** A person an admin invited enters the emailed code and chooses a password. Rate limited like every other code step. */
export const POST = publicRoute(async (req) => {
  const b = body.parse(await readJson(req, 4_000));
  await limit(`join:${b.email}:${clientIp(req)}`, 10, 900);
  await assertUnder(`join-fail:${b.email}`, 30); // failures only, so a stranger's traffic cannot block the real person
  let joined;
  try { joined = await acceptInvite(b.email, b.code, b.password); }
  catch (e) { if (e === WRONG_CODE) await recordFailure(`join-fail:${b.email}`, 900); throw e; }
  await startSession(joined.user.id, await trustDevice(joined.user.id, await deviceToken()));
  return Response.json(joined);
});
