import { z } from "zod";
import { publicRoute, readJson } from "@/server/api";
import { clientIp } from "@/server/ip";
import { assertUnder, AuthError, WRONG_CODE, finishLogin, finishSignup, limit, recordFailure, trustDevice } from "@/server/auth";
import { clearPending, deviceToken, pendingToken, startSession } from "@/server/session";

const body = z.object({ purpose: z.enum(["signup", "new-device"]), email: z.email().toLowerCase(), code: z.string().regex(/^\d{6}$/), password: z.string().max(200).optional() });

export const POST = publicRoute(async (req) => {
  const b = body.parse(await readJson(req, 4_000));
  await limit(`verify:${b.email}:${clientIp(req)}`, 10, 900);
  await assertUnder(`verify-fail:${b.email}`, 30); // failures only: a stranger asking cannot use up the real person's allowance
  if (b.purpose === "signup" && !b.password) throw new AuthError(400, "Enter your password again to confirm.");
  let user;
  try { user = b.purpose === "signup" ? await finishSignup(b.email, b.code, b.password!) : await finishLogin(b.email, b.code, await pendingToken()); }
  catch (e) { if (e === WRONG_CODE) await recordFailure(`verify-fail:${b.email}`, 900); throw e; }
  await startSession(user._id, await trustDevice(user._id, await deviceToken()));
  await clearPending();
  return Response.json({ user: { id: user._id, name: user.name, email: user.email, role: user.role, warehouseIds: user.warehouseIds } });
});
