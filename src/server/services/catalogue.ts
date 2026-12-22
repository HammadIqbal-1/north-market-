import type { ClientSession } from "mongoose";
import type { ProductPatch, ProductWire, WarehouseWire } from "@/lib/validation/sync";
import type { Role } from "@/types/inventory";
import { AuthError } from "../auth";
import { audit, nextSeq } from "../ledger-base";
import { ProductModel, WarehouseModel } from "../models";
import type { Me } from "../session";

export type Mode = "create" | "update" | "upsert";
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;
const ownerOnly = (me: Me) => { if (me.role !== "owner") throw new AuthError(403, "Not allowed."); };

type ProductDoc = { _id: string; name: string; sku: string; barcode?: string | null; category?: string; purchasePrice: number; sellingPrice: number; reorderLevel?: number; active?: boolean; seq?: number };

/** The one place a product leaves the server. Anyone but an owner gets no purchasePrice key at all. */
export const toWireProduct = (p: ProductDoc, role: Role) => ({
  id: p._id, name: p.name, sku: p.sku, ...(p.barcode ? { barcode: p.barcode } : {}), category: p.category ?? "",
  ...(role === "owner" ? { purchasePrice: p.purchasePrice } : {}),
  sellingPrice: p.sellingPrice, reorderLevel: p.reorderLevel ?? 0, active: p.active ?? true, seq: p.seq ?? 0,
});

export const toWireWarehouse = (w: { _id: string; name: string; code: string; active?: boolean; seq?: number }) =>
  ({ id: w._id, name: w.name, code: w.code, active: w.active ?? true, seq: w.seq ?? 0 });

// ponytail: returns every product in one response; two warehouses' catalogue is a few thousand rows. Page it past ~20k.
export async function listProducts(me: Me) {
  const rows = await ProductModel.find().sort({ name: 1 }).lean<ProductDoc[]>();
  return rows.map((p) => toWireProduct(p, me.role));
}

export async function saveProduct(me: Me, input: ProductWire, mode: Mode, session: ClientSession | null = null) {
  ownerOnly(me);
  const cur = await ProductModel.findById(input.id).session(session).lean<ProductDoc>();
  if (mode === "create" && cur) throw new AuthError(409, "That product already exists.");
  if (mode === "update" && !cur) throw new AuthError(404, "Product not found.");
  const { id, barcode, ...fields } = input;
  const seq = await nextSeq(session);
  try {
    await ProductModel.updateOne({ _id: id }, { $set: { ...fields, ...(barcode ? { barcode } : {}), seq }, ...(barcode ? {} : { $unset: { barcode: "" } }) }, { upsert: true, session: session ?? undefined });
  } catch (e) {
    if (isDup(e)) throw new AuthError(409, "That SKU or barcode is already used.");
    throw e;
  }
  if (!cur) await audit(session, me.id, "product.create", "product", id, { sku: input.sku });
  else {
    const changed: Record<string, { from: number; to: number }> = {};
    for (const k of ["purchasePrice", "sellingPrice"] as const) if (cur[k] !== input[k]) changed[k] = { from: cur[k], to: input[k] };
    if (Object.keys(changed).length) await audit(session, me.id, "product.price", "product", id, changed);
    if ((cur.active ?? true) !== input.active) await audit(session, me.id, "product.active", "product", id, { active: input.active });
  }
  return toWireProduct((await ProductModel.findById(id).session(session).lean<ProductDoc>())!, me.role);
}

/** Lays the changed fields over what the server holds now, then saves through the same rules as any other update. */
export async function patchProduct(me: Me, { id, changes }: ProductPatch, session: ClientSession | null) {
  ownerOnly(me);
  const cur = await ProductModel.findById(id).session(session).lean<ProductDoc>();
  if (!cur) throw new AuthError(404, "Product not found.");
  const { barcode, ...next } = {
    name: cur.name, sku: cur.sku, barcode: cur.barcode, category: cur.category ?? "", purchasePrice: cur.purchasePrice,
    sellingPrice: cur.sellingPrice, reorderLevel: cur.reorderLevel ?? 0, active: cur.active ?? true, ...changes,
  };
  return saveProduct(me, { id, ...next, ...(barcode ? { barcode } : {}) }, "update", session);
}

export async function listWarehouses(me: Me) {
  const filter = me.role === "owner" ? {} : { _id: { $in: me.warehouseIds } };
  return (await WarehouseModel.find(filter).sort({ name: 1 }).lean()).map(toWireWarehouse);
}

export async function saveWarehouse(me: Me, input: WarehouseWire, mode: Mode, session: ClientSession | null = null) {
  ownerOnly(me);
  const cur = await WarehouseModel.findById(input.id).session(session).lean();
  if (mode === "create" && cur) throw new AuthError(409, "That warehouse already exists.");
  if (mode === "update" && !cur) throw new AuthError(404, "Warehouse not found.");
  const { id, ...fields } = input;
  const seq = await nextSeq(session);
  try {
    await WarehouseModel.updateOne({ _id: id }, { $set: { ...fields, seq } }, { upsert: true, session: session ?? undefined });
  } catch (e) {
    if (isDup(e)) throw new AuthError(409, "That warehouse code is already used.");
    throw e;
  }
  if (!cur) await audit(session, me.id, "warehouse.create", "warehouse", id, { code: input.code });
  else if ((cur.active ?? true) !== input.active) await audit(session, me.id, "warehouse.active", "warehouse", id, { active: input.active });
  return toWireWarehouse((await WarehouseModel.findById(id).session(session).lean())!);
}
