import { Boxes, ChartColumn, LayoutDashboard, Package, Receipt, Settings, ShoppingCart, Truck, Users, Warehouse } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Role } from "@/types/inventory";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
  /** Shown in the mobile bottom bar; everything else lives under More. */
  primary?: boolean;
}

const all: Role[] = ["owner", "warehouse"];

// Navigation is a convenience; the API still enforces permissions.
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Operations",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: all, primary: true },
      { href: "/inventory", label: "Inventory", icon: Boxes, roles: all, primary: true },
      { href: "/transfers", label: "Transfers", icon: Truck, roles: all, primary: true },
      { href: "/purchases", label: "Purchases", icon: Receipt, roles: all },
      { href: "/sales", label: "Sales", icon: ShoppingCart, roles: all },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { href: "/products", label: "Products", icon: Package, roles: all, primary: true },
      { href: "/warehouses", label: "Warehouses", icon: Warehouse, roles: ["owner"] },
    ],
  },
  { label: "Insight", items: [{ href: "/reports", label: "Reports", icon: ChartColumn, roles: all }] },
  {
    label: "Admin",
    items: [
      { href: "/users", label: "Users", icon: Users, roles: ["owner"] },
      { href: "/settings", label: "Settings", icon: Settings, roles: ["owner"] },
    ],
  },
];

export const navFor = (role: Role) =>
  NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length);
