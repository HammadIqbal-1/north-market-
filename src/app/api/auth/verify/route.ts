import { z } from "zod";
import { publicRoute } from "@/server/api";
import { clientIp } from "@/server/ip";
import { AuthError, finishLogin, finishSignup, limit, trustDevice } from "@/server/auth";
import { clearPending, pendingToken, startSession } from "@/server/session";

const body = z.object({ purpose: z.enum(["signup", "new-device"]), email: z.email().toLowerCase(), code: z.string().regex(/^\d{6}$/), password: z.string().max(200).optional() });

export const POST = publicRoute(async (req) => {
  const b = body.parse(await req.json());
  await limit(`verify:${b.email}:${clientIp(req)}`, 10, 900);
  await limit(`verify-email:${b.email}`, 30, 900);
  if (b.purpose === "signup" && !b.password) throw new AuthError(400, "Enter your password again to confirm.");
  const user = b.purpose === "signup" ? await finishSignup(b.email, b.code, b.password!) : await finishLogin(b.email, b.code, await pendingToken());
  await startSession(user._id, await trustDevice(user._id));
  await clearPending();
  return Response.json({ user: { id: user._id, name: user.name, email: user.email, role: user.role, warehouseIds: user.warehouseIds } });
});
