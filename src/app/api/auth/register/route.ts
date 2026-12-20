import { z } from "zod";
import { limitIp, publicRoute, readJson } from "@/server/api";
import { limit, startSignup } from "@/server/auth";

const body = z.object({ name: z.string().trim().min(2).max(80), email: z.email().toLowerCase(), password: z.string().min(10).max(200) });

export const POST = publicRoute(async (req) => {
  const b = body.parse(await readJson(req, 4_000));
  await limitIp(req, "register-ip", 5, 900);
  await limit(`register:${b.email}`, 3, 900);
  await startSignup(b.name, b.email, b.password);
  return Response.json({ ok: true });
});
