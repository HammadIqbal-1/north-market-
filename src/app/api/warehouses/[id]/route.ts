import { limitUser, readJson, route } from "@/server/api";
import { AuthError } from "@/server/auth";
import { warehouseWire } from "@/lib/validation/sync";
import { saveWarehouse } from "@/server/services/catalogue";

export const PATCH = route(async (req, me, params) => {
  await limitUser(me, "write", 120, 60);
  const body = warehouseWire.parse(await readJson(req));
  if (body.id !== params.id) throw new AuthError(400, "The id in the body must match the URL.");
  return Response.json({ warehouse: await saveWarehouse(me, body, "update") });
}, { roles: ["owner"] });
