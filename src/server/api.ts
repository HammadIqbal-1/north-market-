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
type Handler = (req: Request, me: Me) => Promise<Response>;

const run = (fn: Handler, opts: { public?: boolean; roles?: Role[] }) => async (req: Request) => {
  try {
    guardRequest(req);
    await connectDb();
    return await fn(req, opts.public ? (null as unknown as Me) : await requireUser({ roles: opts.roles }));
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
