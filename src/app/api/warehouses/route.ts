import { limitUser, readJson, route } from "@/server/api";
import { warehouseWire } from "@/lib/validation/sync";
import { listWarehouses, saveWarehouse } from "@/server/services/catalogue";

export const GET = route(async (_req, me) => Response.json({ warehouses: await listWarehouses(me) }));

export const POST = route(async (req, me) => {
  await limitUser(me, "write", 120, 60);
  return Response.json({ warehouse: await saveWarehouse(me, warehouseWire.parse(await readJson(req)), "create") }, { status: 201 });
}, { roles: ["owner"] });
