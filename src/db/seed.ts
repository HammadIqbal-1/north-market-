import { ean13CheckDigit } from "@/lib/ean13";
import { db } from "./local-db";

// Valid EAN-13s so sample products can really be scanned.
const sampleEan = (n: number) => { const d12 = `890100000${String(n).padStart(3, "0")}`; return d12 + ean13CheckDigit(d12); };

const PRODUCTS = [
  ["Smart thermostat", "THM-100", "Climate", 8], ["Wi-Fi door lock", "LCK-210", "Security", 10],
  ["Indoor camera", "CAM-120", "Security", 12], ["Video doorbell", "DBL-300", "Security", 6],
  ["Smart plug (4-pack)", "PLG-040", "Power", 20], ["Motion sensor", "SNS-015", "Sensors", 15],
  ["Hub controller", "HUB-001", "Hubs", 5], ["LED strip 5 m", "LED-505", "Lighting", 10],
] as const;

// Sample data so screens can be built before the sync pull exists.
export async function seedDevData() {
  if (process.env.NODE_ENV === "production") return;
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
}
