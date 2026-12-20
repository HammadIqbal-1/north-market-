import { beforeEach, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { InsufficientStockError } from "./movements";
import { cancelTransfer, createTransfer, dispatchTransfer, receiveTransfer, TransferStateError } from "./transfers";

const src = { id: "w1", code: "WH1" };
const qty = async (w: string) => (await db.stock.get(["a", w]))?.quantity ?? 0;
const make = (quantity = 3, dispatch = false) => createTransfer({ source: src, destinationId: "w2", userId: "u", dispatch, lines: [{ productId: "a", quantity }] });

beforeEach(async () => {
  await Promise.all([db.transfers, db.movements, db.stock, db.outbox, db.meta, db.products].map((t) => t.clear()));
  await db.products.add({ id: "a", name: "A", sku: "A", category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 0, active: true, updatedAt: 0 });
  await db.stock.put({ productId: "a", warehouseId: "w1", quantity: 5 });
});

it("draft moves no stock; dispatch takes from source; receive adds to destination", async () => {
  const t = await make();
  expect(t).toMatchObject({ status: "draft" });
  expect(t.number).toMatch(/^T-NEW-[0-9A-F]{6}$/);
  expect([await qty("w1"), await qty("w2")]).toEqual([5, 0]);
  await dispatchTransfer(t.id, "u");
  expect([await qty("w1"), await qty("w2")]).toEqual([2, 0]); // in transit: nowhere yet
  expect((await receiveTransfer(t.id, "u")).status).toBe("received");
  expect([await qty("w1"), await qty("w2")]).toEqual([2, 3]);
  expect(await db.outbox.count()).toBe(3); // create, dispatch, receive — one command each
});

it("never applies a step twice or out of order", async () => {
  const t = await make();
  await expect(receiveTransfer(t.id, "u")).rejects.toBeInstanceOf(TransferStateError);
  await dispatchTransfer(t.id, "u");
  await expect(dispatchTransfer(t.id, "u")).rejects.toBeInstanceOf(TransferStateError);
  await receiveTransfer(t.id, "u");
  await expect(receiveTransfer(t.id, "u")).rejects.toBeInstanceOf(TransferStateError);
  expect([await qty("w1"), await qty("w2")]).toEqual([2, 3]);
});

it("short stock blocks dispatch and writes nothing; only drafts cancel", async () => {
  const t = await make(9);
  await expect(dispatchTransfer(t.id, "u")).rejects.toBeInstanceOf(InsufficientStockError);
  expect(await qty("w1")).toBe(5);
  expect((await db.transfers.get(t.id))?.status).toBe("draft");
  await cancelTransfer(t.id);
  expect((await db.transfers.get(t.id))?.status).toBe("cancelled");
  const t2 = await make(1, true);
  await expect(cancelTransfer(t2.id)).rejects.toBeInstanceOf(TransferStateError);
});

it("create+dispatch is all-or-nothing", async () => {
  await expect(make(9, true)).rejects.toBeInstanceOf(InsufficientStockError);
  expect(await db.transfers.count() + (await db.outbox.count())).toBe(0);
});
