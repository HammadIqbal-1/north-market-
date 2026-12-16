import { z } from "zod";
import { clientIp, route } from "@/server/api";
import { limit, startSignup } from "@/server/auth";

const body = z.object({ name: z.string().trim().min(2).max(80), email: z.email().toLowerCase(), password: z.string().min(10).max(200) });

export const POST = route(async (req) => {
  const b = body.parse(await req.json());
  await limit(`register:${clientIp(req)}`, 5, 900);
  await startSignup(b.name, b.email, b.password);
  return Response.json({ ok: true });
});
