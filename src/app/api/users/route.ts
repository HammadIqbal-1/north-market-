import { after } from "next/server";
import { limitUser, readJson, route } from "@/server/api";
import { inviteWire } from "@/lib/validation/users-api";
import { sendInviteMail } from "@/server/mail";
import { inviteUser, listUsers } from "@/server/services/users";

export const GET = route(async (_req, me) => Response.json({ users: await listUsers(me) }), { roles: ["owner"] });

export const POST = route(async (req, me) => {
  await limitUser(me, "write", 60, 60);
  const user = await inviteUser(me, inviteWire.parse(await readJson(req)));
  // After the answer, so a slow mail server never holds up the owner. The link needs a trusted origin: APP_URL in production, else this request's.
  const origin = process.env.APP_URL ?? new URL(req.url).origin;
  after(() => sendInviteMail(user.email, user.name, origin).catch((e) => console.error("invite mail failed", e instanceof Error ? e.message : e)));
  return Response.json({ user }, { status: 201 });
}, { roles: ["owner"] });
