import "server-only";
import { ZodError } from "zod";
import { AuthError } from "./auth";
import { connectDb } from "./mongo";

/** Wraps a Route Handler: connects Mongo, turns thrown auth/validation errors into JSON, hides everything else. */
export const route = (fn: (req: Request) => Promise<Response>) => async (req: Request) => {
  try {
    await connectDb();
    return await fn(req);
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) return Response.json({ error: "Check the form and try again.", fields: e.flatten().fieldErrors }, { status: 400 });
    console.error(e);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
};

export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
