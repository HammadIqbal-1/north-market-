import { limitUser, readJson, route } from "@/server/api";
import { AuthError } from "@/server/auth";
import { productWire } from "@/lib/validation/sync";
import { saveProduct } from "@/server/services/catalogue";

export const PATCH = route(async (req, me, params) => {
  await limitUser(me, "write", 120, 60);
  const body = productWire.parse(await readJson(req));
  if (body.id !== params.id) throw new AuthError(400, "The id in the body must match the URL.");
  return Response.json({ product: await saveProduct(me, body, "update") });
}, { roles: ["owner"] });
