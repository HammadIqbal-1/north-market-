import { beforeEach, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { saveUser, setUserActive, UserError } from "./users";

beforeEach(async () => {
  await Promise.all([db.users, db.warehouses, db.outbox].map((t) => t.clear()));
  await db.warehouses.add({ id: "w1", name: "One", code: "W1", active: true });
});

it("creates users: owners get no warehouse list, warehouse users need one, usernames are unique", async () => {
  const owner = await saveUser({ name: "Ana", username: "ana", role: "owner", warehouseIds: ["w1"] });
  expect(owner.warehouseIds).toEqual([]);
  await expect(saveUser({ name: "Bo", username: "bo", role: "warehouse", warehouseIds: [] })).rejects.toBeInstanceOf(UserError);
  await expect(saveUser({ name: "Bo", username: "bo", role: "warehouse", warehouseIds: ["nope"] })).rejects.toBeInstanceOf(UserError);
  const bo = await saveUser({ name: "Bo", username: "bo", role: "warehouse", warehouseIds: ["w1"] });
  expect(bo.warehouseIds).toEqual(["w1"]);
  await expect(saveUser({ name: "Other", username: "bo", role: "owner", warehouseIds: [] })).rejects.toThrow(/taken/);
  expect(await db.outbox.count()).toBe(2);
});

it("always keeps an active owner, and you can't disable yourself", async () => {
  const a = await saveUser({ name: "A", username: "aaa", role: "owner", warehouseIds: [] });
  const b = await saveUser({ name: "B", username: "bbb", role: "owner", warehouseIds: [] });
  await expect(setUserActive(a.id, false, a.id)).rejects.toThrow(/own account/);
  await setUserActive(b.id, false, a.id);
  await expect(setUserActive(a.id, false, "someone")).rejects.toThrow(/active owner/);
  await expect(saveUser({ name: "A", username: "aaa", role: "warehouse", warehouseIds: ["w1"] }, a.id)).rejects.toThrow(/active owner/);
  expect((await setUserActive(b.id, true, a.id)).active).toBe(true);
});
