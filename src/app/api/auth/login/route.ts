import { z } from "zod";
import { clientIp, route } from "@/server/api";
import { limit, startLogin } from "@/server/auth";
import { deviceToken, startSession } from "@/server/session";

const body = z.object({ email: z.email().toLowerCase(), password: z.string().min(1).max(200) });

export const POST = route(async (req) => {
  const b = body.parse(await req.json());
  await limit(`login-ip:${clientIp(req)}`, 20, 900);
  await limit(`login:${b.email}`, 10, 900);
  const r = await startLogin(b.email, b.password, await deviceToken());
  if ("otp" in r) return Response.json({ otp: true });
  await startSession(r.user._id);
  const u = r.user;
  return Response.json({ user: { id: u._id, name: u.name, email: u.email, role: u.role, warehouseIds: u.warehouseIds } });
});
