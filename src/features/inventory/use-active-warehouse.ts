"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useSyncExternalStore } from "react";
import { db } from "@/db/local-db";

const KEY = "north.activeWarehouse";
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb));

/** The warehouse every stock operation acts on. Persisted per device. */
export function useActiveWarehouse() {
  const warehouses = useLiveQuery(() => db.warehouses.filter((w) => w.active).toArray(), []);
  const stored = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => null);
  const active = warehouses?.find((w) => w.id === stored) ?? warehouses?.[0];
  const select = useCallback((id: string) => {
    localStorage.setItem(KEY, id);
    listeners.forEach((l) => l());
  }, []);
  return { warehouses: warehouses ?? [], active, select, loading: warehouses === undefined };
}
