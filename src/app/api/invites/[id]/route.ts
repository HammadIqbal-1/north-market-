import { after } from "next/server";
import { z } from "zod";
import { limitUser, route } from "@/server/api";
import { sendInviteMail } from "@/server/mail";
import { cancelInvite, resendInvite } from "@/server/services/invites";

const idOf = (params: Record<string, string>) => z.string().min(1).max(64).parse(params.id);

/** Resend: a fresh code and a fresh week. */
export const POST = route(async (req, me, params) => {
  await limitUser(me, "write", 60, 60);
  const { invite, code } = await resendInvite(me, idOf(params));
  const origin = process.env.APP_URL ?? new URL(req.url).origin;
  after(() => sendInviteMail(invite.email, invite.name, code, origin).catch((e) => console.error("invite mail failed", e instanceof Error ? e.message : e)));
  return Response.json({ invite });
}, { roles: ["owner"] });

export const DELETE = route(async (_req, me, params) => {
  await limitUser(me, "write", 60, 60);
  await cancelInvite(me, idOf(params));
  return Response.json({ ok: true });
}, { roles: ["owner"] });
