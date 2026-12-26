import { z } from "zod";

// Wire format of an offline command. Strict on purpose: the client never sends a balance, total, role, userId or
// createdBy, so a key the server did not ask for is a bug or an attack and the whole command is refused.
const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().min(1).max(max);
/** Printable ASCII only: bill and return numbers become Code 128 barcodes, which cannot hold anything else. */
const ascii = (max: number) => z.string().trim().min(1).max(max).regex(/^[\x20-\x7E]+$/);
const qty = z.number().int().min(1).max(1_000_000);
const money = z.number().min(0).max(1e9);
const at = z.number().int().min(0);

const lineBase = { productId: id, name: text(120), sku: text(40), quantity: qty };
const billLine = z.object({ ...lineBase, unitPrice: money }).strict();
const lines = z.array(billLine).min(1).max(200);

const movement = z.object({
  transactionId: id, productId: id, warehouseId: id,
  type: z.enum(["opening", "stock_in", "stock_out", "adjustment"]),
  quantityDelta: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0, "Quantity cannot be zero"),
  reason: z.string().trim().max(300).optional(),
  reference: z.string().trim().max(60).optional(),
}).strict();

const bill = z.object({ id, kind: z.enum(["sale", "purchase"]), billNo: ascii(30), warehouseId: id, customerName: text(80).optional(), lines }).strict();

const salesReturn = z.object({
  id, returnNo: ascii(30), billId: id, billNo: ascii(30), warehouseId: id, lines,
  reason: z.enum(["changed_mind", "faulty", "wrong_item", "other"]), restock: z.boolean(),
}).strict();

const transfer = z.object({
  action: z.enum(["create", "dispatch", "receive", "cancel"]),
  id, number: text(30), sourceId: id, destinationId: id,
  lines: z.array(z.object(lineBase).strict()).min(1).max(200),
}).strict();

const barcode = z.string().trim().min(1).max(64);
const productFields = {
  name: text(120), sku: text(40), barcode: barcode.optional(), category: text(60),
  purchasePrice: money, sellingPrice: money, reorderLevel: z.number().int().min(0).max(1_000_000), active: z.boolean(),
};
export const productWire = z.object({ id, ...productFields }).strict();
/** An offline edit: only the fields that changed. A null barcode removes it. */
const productPatch = z.object({ id, changes: z.object({ ...productFields, barcode: barcode.nullable() }).partial().strict() }).strict();

export const warehouseWire = z.object({ id, name: text(40), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/), active: z.boolean() }).strict();

const wrap = <K extends string, P extends z.ZodType>(kind: K, payload: P) =>
  z.object({ kind: z.literal(kind), transactionId: id, clientCreatedAt: at, payload }).strict();

// Users are not here: they change only through the online, owner-only /api/users routes.
export const commandSchema = z.discriminatedUnion("kind", [
  wrap("movement", movement), wrap("bill", bill), wrap("return", salesReturn),
  wrap("transfer", transfer), wrap("product", z.union([productWire, productPatch])), wrap("warehouse", warehouseWire),
]);

export const pushBodySchema = z.object({ deviceId: id, items: z.array(commandSchema).min(1).max(50) }).strict();

export type Command = z.infer<typeof commandSchema>;
export type ProductWire = z.infer<typeof productWire>;
export type ProductPatch = z.infer<typeof productPatch>;
export type WarehouseWire = z.infer<typeof warehouseWire>;
export type PushBody = z.infer<typeof pushBodySchema>;
export interface PushResult { transactionId: string; status: "accepted" | "rejected"; reason?: string }
