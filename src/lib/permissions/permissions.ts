import type { Role } from "@/types/inventory";

/** What people see in the UI. Stored role ids stay "owner" and "warehouse". */
export const ROLE_LABEL: Record<Role, string> = { owner: "Admin", warehouse: "Salesman" };

/**
 * Things beyond "can open the screen" (that is the nav table's job):
 * cost = purchase cost, margin and stock value; stock = change stock and see its history; bills = every user's bills.
 * Hiding is a convenience; the server must enforce the same rules.
 */
export type Permission = "cost" | "stock" | "bills";
const PERMISSIONS: Record<Role, readonly Permission[]> = { owner: ["cost", "stock", "bills"], warehouse: [] };

export const can = (role: Role, p: Permission) => PERMISSIONS[role].includes(p);
