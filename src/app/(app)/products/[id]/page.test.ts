// The edit form keeps the values it opened with, so it must be a new form for a different product. There is no DOM test
// library here, so this calls the page with its hooks mocked and looks at what it asks React to draw.
import { isValidElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";

const product = { id: "p-1", name: "Lamp", sku: "L1", category: "c", purchasePrice: 1, sellingPrice: 2, reorderLevel: 0, active: true, updatedAt: 0 };
vi.mock("dexie-react-hooks", () => ({ useLiveQuery: () => ({ product, warehouses: [], stock: [], movements: [] }) }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "p-2" }) })); // just navigated: the query still holds the last product
vi.mock("@/features/auth/session", () => ({ useCan: () => true }));
vi.mock("@/components/products/product-form", () => ({ ProductForm: () => null }));

it("gives the edit form a key from the product it shows", async () => {
  const { ProductForm } = await import("@/components/products/product-form");
  const Page = (await import("./page")).default;
  const find = (node: ReactNode): string | null | undefined => {
    if (Array.isArray(node)) return node.map(find).find((k) => k !== undefined);
    if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
    return node.type === ProductForm ? node.key : find(node.props.children);
  };
  expect(find(Page())).toBe("p-1");
});
