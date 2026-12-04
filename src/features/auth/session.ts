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

// ponytail: until the auth phase there is no password or server session, so this device simply remembers who signed in.
// No saved sign-in falls back to the first admin so a fresh dev database still opens.
const FALLBACK: Session = { id: "owner-1", name: "Owner", role: "owner", warehouseIds: [] };

export function signIn(u: AppUser) {
  localStorage.setItem(KEY, JSON.stringify({ id: u.id, name: u.name, role: u.role, warehouseIds: u.warehouseIds } satisfies Session));
  emit();
}
export function signOut() {
  localStorage.removeItem(KEY);
  emit();
}

export function useSession(): Session {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => null);
  return useMemo(() => {
    try { return raw ? (JSON.parse(raw) as Session) : FALLBACK; } catch { return FALLBACK; }
  }, [raw]);
}

export const useCan = (p: Permission) => can(useSession().role, p);
