// The form's own submit handler with the real saveProduct. There is no DOM test library here, so React's state is stored by
// call order and FormData is a plain map.
import { isValidElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { db } from "@/db/local-db";
import type { Product } from "@/types/inventory";

let slots: unknown[] = [], next = 0;
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: (initial: unknown) => {
    const at = next++;
    if (!(at in slots)) slots[at] = initial;
    return [slots[at], (v: unknown) => { slots[at] = v; }];
  },
  useRef: () => ({ current: null }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));
vi.mock("@/features/auth/session", () => ({ useSession: () => ({ id: "u-1" }) }));
vi.mock("@/features/inventory/use-active-warehouse", () => ({ useActiveWarehouse: () => ({ active: undefined }) }));
vi.mock("@/components/scan/camera-scanner", () => ({ useCameraSupported: () => false }));
vi.mock("@/components/scan/lazy-camera-scanner", () => ({ CameraScanner: () => null }));

const { ProductForm } = await import("./product-form");

const product: Product = { id: "p-1", name: "Lamp", sku: "L1", barcode: "111", category: "c", purchasePrice: 5, sellingPrice: 10, reorderLevel: 0, active: true, updatedAt: 0 };

type Props = { children?: ReactNode; name?: string; value?: string; onChange?: (e: unknown) => void; onSubmit?: (e: unknown) => Promise<void> };
function elements(node: ReactNode): Props[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Props>(node)) return [];
  return [node.props, ...elements(node.props.children)];
}
const draw = (p: Product) => { next = 0; return elements(ProductForm({ product: p })); };
/** What the person sees in the boxes: typed values win, otherwise what the form first showed. */
async function save(p: Product, typed: Record<string, string> = {}) {
  const barcode = draw(p).find((e) => e.name === "barcode")!;
  if ("barcode" in typed) barcode.onChange!({ target: { value: typed.barcode } });
  const boxes = new Map(Object.entries({
    name: "Lamp", sku: "L1", category: "c", purchasePrice: "5", sellingPrice: "10", reorderLevel: "0", active: "on", ...typed,
    barcode: draw(p).find((e) => e.name === "barcode")!.value!,
  }));
  await draw(p).find((e) => e.onSubmit)!.onSubmit!({ preventDefault: () => {}, currentTarget: boxes });
}

beforeEach(async () => {
  slots = [];
  vi.stubGlobal("FormData", class { constructor(boxes: Map<string, string>) { return boxes; } });
  for (const t of db.tables) await t.clear();
  await db.products.add(product);
});

it("keeps a barcode another device set after this form removed the old one", async () => {
  await save(product, { barcode: "" });
  expect((await db.products.get("p-1"))?.barcode).toBeUndefined();
  await db.outbox.clear(); // sent

  const pulled = { ...product, barcode: "222" };
  await db.products.put(pulled);
  await save(pulled, { name: "Desk lamp" });

  expect(await db.products.get("p-1")).toMatchObject({ name: "Desk lamp", barcode: "222" });
  const [queued] = await db.outbox.toArray();
  expect(queued).toMatchObject({ kind: "product", changed: ["name"] });
});
