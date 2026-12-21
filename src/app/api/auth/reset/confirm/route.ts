import { z } from "zod";
import { publicRoute, readJson } from "@/server/api";
import { clientIp } from "@/server/ip";
import { assertUnder, WRONG_CODE, finishReset, limit, recordFailure, trustDevice } from "@/server/auth";
import { clearPending, deviceToken, pendingToken, startSession } from "@/server/session";

const body = z.object({ email: z.email().toLowerCase(), code: z.string().regex(/^\d{6}$/), password: z.string().min(10).max(200) });

export const POST = publicRoute(async (req) => {
  const b = body.parse(await readJson(req, 4_000));
  await limit(`reset-confirm:${b.email}:${clientIp(req)}`, 10, 900);
  await assertUnder(`reset-confirm-fail:${b.email}`, 30); // failures only, as on login
  await assertUnder(`reset-confirm-day:${b.email}`, 100); // and a daily total, so new codes cannot keep handing out fresh guesses (about 0.01% a day at 6 digits)
  let user;
  try { user = await finishReset(b.email, b.code, b.password, await pendingToken()); }
  catch (e) { if (e === WRONG_CODE) { await recordFailure(`reset-confirm-fail:${b.email}`, 900); await recordFailure(`reset-confirm-day:${b.email}`, 86400); } throw e; }
  await startSession(user._id, await trustDevice(user._id, await deviceToken()));
  await clearPending();
  return Response.json({ user: { id: user._id, name: user.name, email: user.email, role: user.role, warehouseIds: user.warehouseIds } });
});
