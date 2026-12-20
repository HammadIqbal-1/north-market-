import { z } from "zod";
import { limitIp, publicRoute, readJson } from "@/server/api";
import { clientIp } from "@/server/ip";
import { assertUnder, AuthError, isTrustedDevice, limit, recordFailure, startLogin } from "@/server/auth";
import { deviceToken, setPending, startSession } from "@/server/session";

const body = z.object({ email: z.email().toLowerCase(), password: z.string().min(1).max(200) });

export const POST = publicRoute(async (req) => {
  const b = body.parse(await readJson(req, 4_000));
  await limitIp(req, "login-ip", 20, 900);
  await limit(`login:${b.email}:${clientIp(req)}`, 10, 900); // a stranger exhausts only their own counter
  // Email-wide ceiling for the whole internet combined: counts failed attempts only, and a device this person already trusts skips it,
  // so a stranger who fills it cannot lock the real owner out of their own phone.
  const token = await deviceToken();
  if (!(token && (await isTrustedDevice(b.email, token)))) await assertUnder(`login-fail:${b.email}`, 30);
  let r;
  try { r = await startLogin(b.email, b.password, token); }
  catch (e) { if (e instanceof AuthError && e.status === 401) await recordFailure(`login-fail:${b.email}`, 900); throw e; }
  if (!("user" in r)) { await setPending(r.bind); return Response.json({ otp: true }); }
  await startSession(r.user._id);
  const u = r.user;
  return Response.json({ user: { id: u._id, name: u.name, email: u.email, role: u.role, warehouseIds: u.warehouseIds } });
});
