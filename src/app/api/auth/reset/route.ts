import { z } from "zod";
import { limitIp, publicRoute } from "@/server/api";
import { limit, startReset } from "@/server/auth";
import { setPending } from "@/server/session";

const body = z.object({ email: z.email().toLowerCase() });

/** Same answer whether or not the email has an account. */
export const POST = publicRoute(async (req) => {
  const b = body.parse(await req.json());
  await limitIp(req, "reset-ip", 5, 900);
  await limit(`reset:${b.email}`, 3, 900);
  await setPending(await startReset(b.email));
  return Response.json({ ok: true });
});
