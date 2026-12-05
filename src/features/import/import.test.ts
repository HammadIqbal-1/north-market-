import { beforeEach, expect, it } from "vitest";
import { db } from "@/db/local-db";
import { importProducts, removeAllProducts } from "@/db/repositories/import";
import { saveProduct } from "@/db/repositories/products";
import type { Warehouse } from "@/types/inventory";
import { parseCsv } from "./parse";
import { buildDrafts } from "./rows";

const wh = [{ id: "w1", name: "Warehouse 1", code: "WH1", active: true }, { id: "w2", name: "Warehouse 2", code: "WH2", active: true }] as Warehouse[];
const clear = () => Promise.all([db.products.clear(), db.stock.clear(), db.movements.clear(), db.outbox.clear()]);
beforeEach(clear);

it("parses quoted CSV, with CRLF line ends", () => {
  expect(parseCsv('Name,SKU\n"Plug, big",P1\r\nCam,C1\n')).toEqual([["Name", "SKU"], ["Plug, big", "P1"], ["Cam", "C1"]]);
});

it("flags bad rows, skips existing SKUs and keeps notes", () => {
  const { drafts } = buildDrafts(parseCsv("Name,SKU,Cost,Price,WH1,Warehouse 2 qty\nA,A1,5,3,10,2\n,B1,1,2,0,0\nC,A1,1,2,0,0\nD,D1,1,2,x,0\nE,E1,1,2,0,0"), wh, new Set(["e1"]));
  expect(drafts.map((d) => d.status)).toEqual(["note", "error", "error", "error", "exists"]);
  expect(drafts[0].quantities).toEqual({ w1: 10, w2: 2 });
});

it("imports good rows, writes opening movements, reports failures, and removal wipes it all", async () => {
  await saveProduct({ name: "Old", sku: "OLD", barcode: "123", category: "X", purchasePrice: 1, sellingPrice: 2, reorderLevel: 0, active: true });
  const { drafts } = buildDrafts(parseCsv("Name,SKU,Barcode,Category,Cost,Price,WH1\nA,A1,,Power,1,2,7\nB,B1,123,Power,1,2,3"), wh, new Set(["old"]));
  const r = await importProducts(drafts, "u1");
  expect(r.imported).toBe(1);
  expect(r.failed).toEqual([{ line: 3, reason: "That barcode is already used by another product." }]);
  const a = await db.products.where("sku").equals("A1").first();
  expect((await db.stock.get([a!.id, "w1"]))?.quantity).toBe(7);
  expect((await db.movements.toArray()).filter((m) => m.type === "opening")).toHaveLength(1);
  await removeAllProducts();
  expect([await db.products.count(), await db.stock.count(), await db.movements.count(), await db.outbox.count()]).toEqual([0, 0, 0, 0]);
});
