import { z } from "zod";
import { route } from "@/server/api";
import { finishLogin, finishSignup, limit, trustDevice } from "@/server/auth";
import { startSession } from "@/server/session";

const body = z.object({ purpose: z.enum(["signup", "new-device"]), email: z.email().toLowerCase(), code: z.string().regex(/^\d{6}$/) });

export const POST = route(async (req) => {
  const b = body.parse(await req.json());
  await limit(`verify:${b.email}`, 10, 900);
  const user = b.purpose === "signup" ? await finishSignup(b.email, b.code) : await finishLogin(b.email, b.code);
  await startSession(user._id, await trustDevice(user._id));
  return Response.json({ user: { id: user._id, name: user.name, email: user.email, role: user.role, warehouseIds: user.warehouseIds } });
});
