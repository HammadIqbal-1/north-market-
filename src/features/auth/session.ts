"use client";

import { useMemo, useSyncExternalStore } from "react";
import { can, type Permission } from "@/lib/permissions/permissions";
import type { AppUser, Role } from "@/types/inventory";

export interface Session {
  id: string;
  name: string;
  role: Role;
  /** Warehouses a salesman works in. Empty for admins, who see all. */
  warehouseIds: string[];
}

const KEY = "north.session";
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb));
const emit = () => listeners.forEach((l) => l());

// Placeholder for the one render before AppShell redirects to /login. It is the least-privileged role and sees no warehouse.
const FALLBACK: Session = { id: "", name: "", role: "warehouse", warehouseIds: [] };

export function signIn(u: Pick<AppUser, "id" | "name" | "role" | "warehouseIds">) {
  localStorage.setItem(KEY, JSON.stringify({ id: u.id, name: u.name, role: u.role, warehouseIds: u.warehouseIds } satisfies Session));
  emit();
}
export function signOut() {
  localStorage.removeItem(KEY);
  emit();
}

/** False when nobody has signed in on this device: AppShell then sends the visitor to /login. */
export const useSignedIn = () => useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) !== null, () => true);

export function useSession(): Session {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => null);
  return useMemo(() => {
    try { return raw ? (JSON.parse(raw) as Session) : FALLBACK; } catch { return FALLBACK; }
  }, [raw]);
}

export const useCan = (p: Permission) => can(useSession().role, p);
