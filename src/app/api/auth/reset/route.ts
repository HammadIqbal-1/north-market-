import { after } from "next/server";
import { z } from "zod";
import { limitIp, publicRoute, readJson } from "@/server/api";
import { clientIp } from "@/server/ip";
import { limit, startReset } from "@/server/auth";
import { pendingToken, setPending } from "@/server/session";

const body = z.object({ email: z.email().toLowerCase() });

/** Same answer whether or not the email has an account. */
export const POST = publicRoute(async (req) => {
  const b = body.parse(await readJson(req, 4_000));
  await limitIp(req, "reset-ip", 5, 900);
  // Per email AND address, so a stranger only uses up their own allowance, never the real person's: one request per 2 minutes, 3 an hour, 6 a day.
  const who = `${b.email}:${clientIp(req)}`;
  await limit(`reset-gap:${who}`, 1, 120);
  await limit(`reset-hour:${who}`, 3, 3600);
  await limit(`reset-day:${who}`, 6, 86400);
  // No email-wide request counter: a stranger could fill it and shut the real person out. A waiting code is never replaced, so mail to one inbox is already at most one per 10 minutes.
  const { bind, send } = await startReset(b.email, await pendingToken());
  await setPending(bind);
  if (send) after(() => send().catch((e) => console.error("reset mail failed", e instanceof Error ? e.message : "unknown"))); // after the answer; never log the code
  return Response.json({ ok: true });
});
