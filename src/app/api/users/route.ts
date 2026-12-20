import { after } from "next/server";
import { limitUser, readJson, route } from "@/server/api";
import { inviteWire } from "@/lib/validation/users-api";
import { sendInviteMail } from "@/server/mail";
import { createInvite } from "@/server/services/invites";
import { listUsers } from "@/server/services/users";

export const GET = route(async (_req, me) => Response.json({ users: await listUsers(me) }), { roles: ["owner"] });

/** Invites someone. The code goes to their inbox after the answer, so a slow mail server never holds up the admin; it is never in the response. */
export const POST = route(async (req, me) => {
  await limitUser(me, "write", 60, 60);
  const { invite, code } = await createInvite(me, inviteWire.parse(await readJson(req)));
  const origin = process.env.APP_URL ?? new URL(req.url).origin;
  after(() => sendInviteMail(invite.email, invite.name, code, origin).catch((e) => console.error("invite mail failed", e instanceof Error ? e.message : e)));
  return Response.json({ invite }, { status: 201 });
}, { roles: ["owner"] });
