import type { ProductInput } from "@/lib/validation/product";
import type { Warehouse } from "@/types/inventory";
import type { Table } from "./parse";

export type RowStatus = "ready" | "note" | "exists" | "error";
export interface DraftRow {
  line: number;
  status: RowStatus;
  messages: string[];
  product?: ProductInput;
  /** Opening stock per warehouse id; only positive whole numbers. */
  quantities: Record<string, number>;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const ALIASES: Record<string, string[]> = {
  name: ["name", "product", "productname", "item", "itemname", "title", "description"],
  sku: ["sku", "code", "itemcode", "productcode", "id"],
  barcode: ["barcode", "ean", "upc", "gtin"],
  category: ["category", "type", "group"],
  cost: ["cost", "costprice", "purchaseprice", "buyprice", "purchasecost"],
  price: ["price", "sellingprice", "saleprice", "retailprice", "mrp"],
  low: ["lowstock", "lowstocklevel", "reorderlevel", "minstock", "minimum", "min"],
};

/** Which file column feeds which field. `qty` maps a column index to a warehouse id. */
export function matchColumns(header: string[], warehouses: Warehouse[]) {
  const fields: Partial<Record<keyof typeof ALIASES, number>> = {};
  const qty = new Map<number, string>();
  header.forEach((h, i) => {
    const n = norm(h);
    const base = n.replace(/(qty|quantity|stock|opening)+$/, "").replace(/^(qty|quantity|stock|opening)+/, "");
    const wh = warehouses.find((w) => base && (norm(w.name) === base || norm(w.code) === base));
    if (wh) return void qty.set(i, wh.id);
    for (const [f, names] of Object.entries(ALIASES)) if (names.includes(n) && fields[f] === undefined) return void (fields[f] = i);
  });
  // A bare "Quantity" column is unambiguous when there is only one warehouse.
  if (qty.size === 0 && warehouses.length === 1) {
    const i = header.findIndex((h) => ["qty", "quantity", "stock", "openingstock"].includes(norm(h)));
    if (i >= 0) qty.set(i, warehouses[0].id);
  }
  return { fields, qty };
}

const num = (v: string | undefined) => {
  const t = (v ?? "").trim();
  if (!t) return undefined;
  const n = Number(t.replace(/[^0-9.\-]/g, ""));
  return t.replace(/[^0-9.\-]/g, "") === "" ? NaN : n;
};

export function buildDrafts(table: Table, warehouses: Warehouse[], existingSkus: Set<string>): { drafts: DraftRow[]; missing: string[] } {
  const [header = [], ...body] = table;
  const { fields, qty } = matchColumns(header, warehouses);
  const missing = (["name", "sku"] as const).filter((f) => fields[f] === undefined);
  const seen = new Set<string>();
  const drafts = body.map((cells, idx): DraftRow => {
    const get = (f: string) => (fields[f] === undefined ? undefined : cells[fields[f]!]?.trim());
    const messages: string[] = [], errors: string[] = [];
    const name = get("name") ?? "", sku = get("sku") ?? "";
    if (!name) errors.push("Missing name");
    if (!sku) errors.push("Missing SKU");
    else if (seen.has(sku.toLowerCase())) errors.push("Duplicate SKU in this file");
    if (sku) seen.add(sku.toLowerCase());
    const cost = num(get("cost")), price = num(get("price")), low = num(get("low"));
    if ([cost, price, low].some((n) => n !== undefined && (Number.isNaN(n) || n < 0))) errors.push("Cost, price and low-stock level must be 0 or more");
    const quantities: Record<string, number> = {};
    for (const [i, wid] of qty) {
      const q = num(cells[i]);
      if (q === undefined || q === 0) continue;
      if (Number.isNaN(q) || q < 0 || !Number.isInteger(q)) errors.push("Quantity must be a whole number, 0 or more");
      else quantities[wid] = q;
    }
    const line = idx + 2;
    if (errors.length) return { line, status: "error", messages: errors, quantities: {} };
    if (existingSkus.has(sku.toLowerCase())) return { line, status: "exists", messages: ["SKU already exists, skipped"], quantities: {} };
    const category = get("category") || "";
    if (!category) messages.push("No category (set to Uncategorised)");
    if (cost === undefined || price === undefined) messages.push("Cost or price missing (set to 0)");
    else if (price < cost) messages.push("Price is below cost");
    const product: ProductInput = { name, sku, barcode: get("barcode") || undefined, category: category || "Uncategorised", purchasePrice: cost ?? 0, sellingPrice: price ?? 0, reorderLevel: Math.floor(low ?? 0), active: true };
    return { line, status: messages.length ? "note" : "ready", messages, product, quantities };
  });
  return { drafts, missing };
}

/** Failed rows as a CSV the admin can fix and re-upload. */
export const failedCsv = (rows: { line: number; reason: string }[]) =>
  ["Row,Reason", ...rows.map((r) => `${r.line},"${r.reason.replace(/"/g, '""')}"`)].join("\n");
