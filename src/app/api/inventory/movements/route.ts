import { z } from "zod";
import { limitUser, route } from "@/server/api";
import { movementsPage } from "@/server/services/sync";

const query = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.coerce.number().int().min(0).optional(),
  warehouseId: z.string().min(1).max(64).optional(),
  productId: z.string().min(1).max(64).optional(),
});

export const GET = route(async (req, me) => {
  await limitUser(me, "sync", 120, 60);
  return Response.json(await movementsPage(query.parse(Object.fromEntries(new URL(req.url).searchParams))));
}, { roles: ["owner"] });
