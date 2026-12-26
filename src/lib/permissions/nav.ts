import { Boxes, ChartColumn, LayoutDashboard, Package, Receipt, Settings, ShoppingCart, Truck, Undo2, Users, Warehouse } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Role } from "@/types/inventory";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
  /** Roles for whom this is a tab in the mobile bottom bar; everything else lives under More. */
  primary?: Role[];
}

const all: Role[] = ["owner", "warehouse"];
const admin: Role[] = ["owner"];

// Navigation is a convenience; the API still enforces permissions.
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Operations",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: admin, primary: admin },
      { href: "/sales", label: "Sales", icon: ShoppingCart, roles: all, primary: ["warehouse"] },
      { href: "/returns", label: "Returns", icon: Undo2, roles: all },
      { href: "/inventory", label: "Inventory", icon: Boxes, roles: all, primary: all },
      { href: "/transfers", label: "Transfers", icon: Truck, roles: all, primary: all },
      { href: "/purchases", label: "Purchases", icon: Receipt, roles: admin },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { href: "/products", label: "Products", icon: Package, roles: all, primary: all },
      { href: "/warehouses", label: "Warehouses", icon: Warehouse, roles: admin },
    ],
  },
  { label: "Insight", items: [{ href: "/reports", label: "Reports", icon: ChartColumn, roles: admin }] },
  { label: "Admin", items: [{ href: "/users", label: "Users", icon: Users, roles: admin }] },
  { label: "Account", items: [{ href: "/settings", label: "Settings", icon: Settings, roles: all }] },
];

export const navFor = (role: Role) =>
  NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length);

/** Screens inside a nav section that need more than the section itself. */
const EXTRA: { prefix: string; roles: Role[] }[] = [{ prefix: "/inventory/movements", roles: admin }, { prefix: "/transfers/new", roles: admin }, { prefix: "/notifications", roles: ["warehouse"] }];

/** Where a role starts, and where it is sent when it opens a screen it may not use. */
export const homeFor = (role: Role) => navFor(role)[0].items[0].href;

export function allowed(role: Role, path: string) {
  const on = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
  const hit = EXTRA.find((e) => on(e.prefix)) ?? NAV_GROUPS.flatMap((g) => g.items).find((i) => on(i.href));
  return !hit || hit.roles.includes(role);
}
