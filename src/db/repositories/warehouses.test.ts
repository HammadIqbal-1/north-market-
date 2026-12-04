import { beforeEach, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { saveWarehouse, setWarehouseActive, WarehouseError } from "./warehouses";

beforeEach(async () => {
  await Promise.all([db.warehouses, db.stock, db.transfers, db.outbox].map((t) => t.clear()));
});

it("creates, queues for sync, and rejects duplicate names and codes", async () => {
  const w = await saveWarehouse({ name: "North Yard", code: "NY" });
  expect(w).toMatchObject({ code: "NY", active: true });
  expect(await db.outbox.count()).toBe(1);
  await expect(saveWarehouse({ name: "north yard", code: "NY2" })).rejects.toBeInstanceOf(WarehouseError);
  await expect(saveWarehouse({ name: "Other", code: "NY" })).rejects.toBeInstanceOf(WarehouseError);
});

it("renaming keeps the code (it is already printed on bills)", async () => {
  const w = await saveWarehouse({ name: "North Yard", code: "NY" });
  const renamed = await saveWarehouse({ name: "North Depot", code: "ZZ" }, w.id);
  expect(renamed).toMatchObject({ name: "North Depot", code: "NY" });
});

it("can't switch off a warehouse that holds stock, has open transfers, or is the last one", async () => {
  const a = await saveWarehouse({ name: "A", code: "AA" });
  const b = await saveWarehouse({ name: "B", code: "BB" });
  await db.stock.put({ productId: "p", warehouseId: a.id, quantity: 3 });
  await expect(setWarehouseActive(a.id, false)).rejects.toThrow(/3 units/);
  await db.stock.clear();
  await db.transfers.add({ id: "t", number: "T-1", sourceId: a.id, destinationId: b.id, lines: [], status: "dispatched", createdBy: "u", createdAt: 0, sync: "pending" });
  await expect(setWarehouseActive(a.id, false)).rejects.toThrow(/in progress/);
  await db.transfers.clear();
  expect((await setWarehouseActive(a.id, false)).active).toBe(false);
  await expect(setWarehouseActive(b.id, false)).rejects.toThrow(/At least one/);
  expect((await setWarehouseActive(a.id, true)).active).toBe(true);
});
