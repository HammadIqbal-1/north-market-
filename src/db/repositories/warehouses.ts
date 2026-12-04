import { db } from "@/db/local-db";
import type { Warehouse } from "@/types/inventory";
import type { WarehouseInput } from "@/lib/validation/warehouse";
import { enqueue } from "./outbox";

/** A rule the owner can fix, e.g. a duplicate code or a warehouse that still holds stock. The message is safe to show. */
export class WarehouseError extends Error {}

/** Creates or renames a warehouse. The code is fixed once created: it is already printed on bills and transfers. */
export const saveWarehouse = (input: WarehouseInput, id?: string): Promise<Warehouse> =>
  db.transaction("rw", db.warehouses, db.outbox, async () => {
    const all = await db.warehouses.toArray();
    const current = id ? all.find((w) => w.id === id) : undefined;
    if (id && !current) throw new WarehouseError("That warehouse isn't on this device.");
    const others = all.filter((w) => w.id !== id);
    if (others.some((w) => w.name.toLowerCase() === input.name.toLowerCase())) throw new WarehouseError("Another warehouse already has that name.");
    if (!current && others.some((w) => w.code === input.code)) throw new WarehouseError("Another warehouse already uses that code.");
    const next: Warehouse = { id: current?.id ?? crypto.randomUUID(), name: input.name, code: current?.code ?? input.code, active: current?.active ?? true };
    await db.warehouses.put(next);
    await enqueue("warehouse", next);
    return next;
  });

/** Switch a warehouse on or off. Turning one off is blocked while it holds stock, has transfers in progress, or is the last one on. */
export const setWarehouseActive = (id: string, active: boolean): Promise<Warehouse> =>
  db.transaction("rw", db.warehouses, db.stock, db.transfers, db.outbox, async () => {
    const w = await db.warehouses.get(id);
    if (!w) throw new WarehouseError("That warehouse isn't on this device.");
    if (!active) {
      const units = (await db.stock.where("warehouseId").equals(id).toArray()).reduce((n, s) => n + s.quantity, 0);
      if (units > 0) throw new WarehouseError(`${w.name} still holds ${units} ${units === 1 ? "unit" : "units"}. Transfer or sell them first.`);
      const open = await db.transfers.filter((t) => (t.status === "draft" || t.status === "dispatched") && (t.sourceId === id || t.destinationId === id)).count();
      if (open > 0) throw new WarehouseError(`${w.name} has ${open} ${open === 1 ? "transfer" : "transfers"} in progress. Finish or cancel ${open === 1 ? "it" : "them"} first.`);
      if ((await db.warehouses.filter((x) => x.active && x.id !== id).count()) === 0) throw new WarehouseError("At least one warehouse has to stay active.");
    }
    const next = { ...w, active };
    await db.warehouses.put(next);
    await enqueue("warehouse", next);
    return next;
  });
