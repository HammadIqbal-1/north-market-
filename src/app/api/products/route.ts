import { limitUser, readJson, route } from "@/server/api";
import { productWire } from "@/lib/validation/sync";
import { listProducts, saveProduct } from "@/server/services/catalogue";

export const GET = route(async (_req, me) => Response.json({ products: await listProducts(me) }));

export const POST = route(async (req, me) => {
  await limitUser(me, "write", 120, 60);
  return Response.json({ product: await saveProduct(me, productWire.parse(await readJson(req)), "create") }, { status: 201 });
}, { roles: ["owner"] });
