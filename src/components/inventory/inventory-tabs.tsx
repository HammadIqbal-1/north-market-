import { NavLink } from "@/components/navigation/nav-link";

/** Sub-navigation for the Inventory area. `exact` keeps "Stock" from matching /inventory/movements. */
export function InventoryTabs() {
  const tab = "inline-flex h-11 items-center border-b-2 border-transparent px-4 font-semibold text-muted";
  return (
    <nav aria-label="Inventory sections" className="mt-4 flex border-b border-border">
      <NavLink href="/inventory" exact className={tab} activeClassName="border-coral text-ink">Stock</NavLink>
      <NavLink href="/inventory/movements" className={tab} activeClassName="border-coral text-ink">Movements</NavLink>
    </nav>
  );
}
