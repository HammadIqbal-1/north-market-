import { after } from "next/server";
import { z } from "zod";
import { limitIp, publicRoute, readJson } from "@/server/api";
import { clientIp } from "@/server/ip";
import { limit, startReset } from "@/server/auth";
import { setPending } from "@/server/session";

const body = z.object({ email: z.email().toLowerCase() });

/** Same answer whether or not the email has an account. */
export const POST = publicRoute(async (req) => {
  const b = body.parse(await readJson(req, 4_000));
  await limitIp(req, "reset-ip", 5, 900);
  await limit(`reset:${b.email}:${clientIp(req)}`, 3, 900); // a stranger exhausts only their own counter
  await limit(`reset-email:${b.email}`, 12, 900); // email-wide cap on mail sent to one inbox; high enough that the real person is not shut out by one stranger
  const { bind, send } = await startReset(b.email);
  await setPending(bind);
  if (send) after(() => send().catch((e) => console.error("reset mail failed", e instanceof Error ? e.message : "unknown"))); // after the answer; never log the code
  return Response.json({ ok: true });
});
