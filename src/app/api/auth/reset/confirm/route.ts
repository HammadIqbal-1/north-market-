import { z } from "zod";
import { publicRoute } from "@/server/api";
import { clientIp } from "@/server/ip";
import { finishReset, limit, trustDevice } from "@/server/auth";
import { clearPending, pendingToken, startSession } from "@/server/session";

const body = z.object({ email: z.email().toLowerCase(), code: z.string().regex(/^\d{6}$/), password: z.string().min(10).max(200) });

export const POST = publicRoute(async (req) => {
  const b = body.parse(await req.json());
  await limit(`reset-confirm:${b.email}:${clientIp(req)}`, 10, 900);
  await limit(`reset-confirm-email:${b.email}`, 30, 900);
  const user = await finishReset(b.email, b.code, b.password, await pendingToken());
  await startSession(user._id, await trustDevice(user._id));
  await clearPending();
  return Response.json({ user: { id: user._id, name: user.name, email: user.email, role: user.role, warehouseIds: user.warehouseIds } });
});
