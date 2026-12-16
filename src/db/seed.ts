import { ean13CheckDigit } from "@/lib/ean13";
import { db } from "./local-db";
/** Meta key that stops the dev sample data from coming back on this device. */
const NO_SEED = "seed:off";

// Valid EAN-13s so sample products can really be scanned.
const sampleEan = (n: number) => { const d12 = `890100000${String(n).padStart(3, "0")}`; return d12 + ean13CheckDigit(d12); };

const PRODUCTS = [
  ["Smart thermostat", "THM-100", "Climate", 8], ["Wi-Fi door lock", "LCK-210", "Security", 10],
  ["Indoor camera", "CAM-120", "Security", 12], ["Video doorbell", "DBL-300", "Security", 6],
  ["Smart plug (4-pack)", "PLG-040", "Power", 20], ["Motion sensor", "SNS-015", "Sensors", 15],
  ["Hub controller", "HUB-001", "Hubs", 5], ["LED strip 5 m", "LED-505", "Lighting", 10],
] as const;

/** Wipes every local table and keeps the dev sample data from coming back. */
export async function clearDevData() {
  await db.transaction("rw", db.tables, async () => {
    for (const t of db.tables) await t.clear();
    await db.meta.put({ key: NO_SEED, value: true });
  });
}

// Sample data so screens can be built before the sync pull exists.
export async function seedDevData() {
  if (process.env.NODE_ENV === "production" || (await db.meta.get(NO_SEED))) return;
  // Sample products (ids p-N) always carry their scannable EAN; earlier dev barcodes had an invalid check digit.
  await db.products.toCollection().modify((p) => {
    if (/^p-\d+$/.test(p.id)) p.barcode = sampleEan(Number(p.id.slice(2)));
  });
  const now = Date.now();
  const products = PRODUCTS;
  await db.transaction("rw", db.warehouses, db.products, db.stock, async () => {
    // Check inside the transaction: StrictMode runs this effect twice concurrently.
    if ((await db.warehouses.count()) > 0) return;
    await db.warehouses.bulkAdd([
      { id: "wh-1", name: "Warehouse 1", code: "WH1", active: true },
      { id: "wh-2", name: "Warehouse 2", code: "WH2", active: true },
    ]);
    await db.products.bulkAdd(
      products.map(([name, sku, category, reorderLevel], i) => ({
        id: `p-${i + 1}`, name, sku, category, reorderLevel, active: true, updatedAt: now,
        purchasePrice: 20 + i * 7, sellingPrice: 35 + i * 11,
        barcode: sampleEan(i + 1),
      })),
    );
    await db.stock.bulkAdd(
      products.flatMap(([, , , reorder], i) => [
        { productId: `p-${i + 1}`, warehouseId: "wh-1", quantity: i % 3 === 0 ? Math.max(0, reorder - 4) : reorder * 3 },
        { productId: `p-${i + 1}`, warehouseId: "wh-2", quantity: i % 4 === 0 ? 2 : reorder * 2 },
      ]),
    );
  });
  // Sample accounts: two owners and one warehouse user per warehouse, as in the requirements.
  await db.transaction("rw", db.users, async () => {
    if ((await db.users.count()) > 0) return;
    await db.users.bulkAdd([
      { id: "owner-1", name: "Owner", username: "owner", role: "owner", warehouseIds: [], active: true, createdAt: now },
      { id: "owner-2", name: "Second owner", username: "owner2", role: "owner", warehouseIds: [], active: true, createdAt: now },
      { id: "user-wh1", name: "Warehouse 1 staff", username: "wh1", role: "warehouse", warehouseIds: ["wh-1"], active: true, createdAt: now },
      { id: "user-wh2", name: "Warehouse 2 staff", username: "wh2", role: "warehouse", warehouseIds: ["wh-2"], active: true, createdAt: now },
    ]);
  });
}

/**
 * Dev only: two weeks of past stock in/out so the dashboard charts have something to draw.
 * Every "in" is matched by a later "out" of the same size, so balances stay equal to the ledger.
 */
export async function seedHistory() {
  if (process.env.NODE_ENV === "production") return;
  await db.transaction("rw", db.movements, db.products, db.meta, async () => {
    if (await db.meta.get("seed:history") || !(await db.products.get("p-1"))) return;
    const now = Date.now();
    const rows = PRODUCTS.flatMap((_, i) => ["wh-1", "wh-2"].flatMap((warehouseId, w) => [0, 1, 2].flatMap((k) => {
      const inDay = 12 - ((i * 3 + w * 5 + k * 4) % 9); // 4..12 days ago
      const outDay = inDay - 1 - ((i + k) % 3);
      const qty = 2 + ((i + k * 3 + w) % 6);
      const at = (day: number) => now - day * 86_400_000 - ((i * 37 + k * 11) % 600) * 60_000;
      const base = { productId: `p-${i + 1}`, warehouseId, userId: "seed", sync: "synced" as const };
      return [
        { ...base, transactionId: `seed-${i}-${w}-${k}-in`, type: "stock_in" as const, quantityDelta: qty, clientCreatedAt: at(inDay) },
        { ...base, transactionId: `seed-${i}-${w}-${k}-out`, type: "stock_out" as const, quantityDelta: -qty, reference: "S-SEED", clientCreatedAt: at(outDay) },
      ];
    })));
    await db.movements.bulkPut(rows);
    await db.meta.put({ key: "seed:history", value: true });
  });
}
