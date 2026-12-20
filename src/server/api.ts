import "server-only";
import { ZodError } from "zod";
import { AuthError, limit } from "./auth";
import { guardRequest } from "./guard";
import { clientIp } from "./ip";
import { connectDb } from "./mongo";
import { requireUser, type Me } from "./session";
import type { Role } from "@/types/inventory";

/**
 * Every Route Handler is built with `route` (locked: needs a signed-in user, optionally a role) or `publicRoute`
 * (open on purpose, only for sign-in and sign-up). A test lists the allowed public routes, so a new API
 * cannot be left open by accident. Handlers still check warehouse access with `requireUser({ warehouseId })`.
 */
type Params = Record<string, string>;
type Handler = (req: Request, me: Me, params: Params) => Promise<Response>;

/** Every API answer, errors included, is private to this one request: no browser, proxy or CDN may keep a copy. */
const noStore = (res: Response) => { res.headers.set("Cache-Control", "no-store"); return res; };

const run = (fn: Handler, opts: { public?: boolean; roles?: Role[] }) => async (req: Request, ctx?: { params: Promise<Params> }) => noStore(await attempt(fn, opts, req, ctx));

const attempt = async (fn: Handler, opts: { public?: boolean; roles?: Role[] }, req: Request, ctx?: { params: Promise<Params> }) => {
  try {
    guardRequest(req);
    await connectDb();
    return await fn(req, opts.public ? (null as unknown as Me) : await requireUser({ roles: opts.roles }), (await ctx?.params) ?? {});
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) return Response.json({ error: "Check the form and try again.", fields: e.flatten().fieldErrors }, { status: 400 });
    if (e instanceof SyntaxError) return Response.json({ error: "Invalid request." }, { status: 400 });
    console.error(e);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
};

export const route = (fn: Handler, opts: { roles?: Role[] } = {}) => run(fn, opts);
export const publicRoute = (fn: (req: Request) => Promise<Response>) => run((req) => fn(req), { public: true });

/** Per-IP limit; an unknown IP shares one bucket with a quarter of the allowance. */
export function limitIp(req: Request, scope: string, max: number, seconds: number) {
  const ip = clientIp(req);
  return limit(`${scope}:${ip}`, ip === "unknown" ? Math.ceil(max / 4) : max, seconds);
}

/** Per-signed-in-user limit for writes and sync, so one stolen or buggy client cannot hammer the database. */
export const limitUser = (me: Me, scope: string, max: number, seconds: number) => limit(`${scope}:${me.id}`, max, seconds);

/** Reads a JSON body but refuses a huge one up front (413), before Zod ever sees it. SyntaxError becomes a 400 in run(). */
export async function readJson(req: Request, maxBytes = 100_000): Promise<unknown> {
  if (Number(req.headers.get("content-length")) > maxBytes) throw new AuthError(413, "That request is too large.");
  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      void reader.cancel();
      throw new AuthError(413, "That request is too large.");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
