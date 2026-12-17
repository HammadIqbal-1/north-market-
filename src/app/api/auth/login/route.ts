import { z } from "zod";
import { limitIp, publicRoute } from "@/server/api";
import { clientIp } from "@/server/ip";
import { limit, startLogin } from "@/server/auth";
import { deviceToken, setPending, startSession } from "@/server/session";

const body = z.object({ email: z.email().toLowerCase(), password: z.string().min(1).max(200) });

export const POST = publicRoute(async (req) => {
  const b = body.parse(await req.json());
  await limitIp(req, "login-ip", 20, 900);
  await limit(`login:${b.email}:${clientIp(req)}`, 10, 900); // a stranger exhausts only their own counter
  await limit(`login-email:${b.email}`, 30, 900); // higher ceiling for the whole internet combined
  const r = await startLogin(b.email, b.password, await deviceToken());
  if (!("user" in r)) { await setPending(r.bind); return Response.json({ otp: true }); }
  await startSession(r.user._id);
  const u = r.user;
  return Response.json({ user: { id: u._id, name: u.name, email: u.email, role: u.role, warehouseIds: u.warehouseIds } });
});
