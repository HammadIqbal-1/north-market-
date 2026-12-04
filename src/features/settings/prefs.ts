"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Per-device preferences. Shop details are typed once per computer until the server owns them. */
const DEFAULTS = { shopAddress: "", shopPhone: "", taxNumber: "", receiptFooter: "", scanSound: true };
export type Prefs = typeof DEFAULTS;

const KEY = (k: keyof Prefs) => `north.pref.${k}`;
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb));

export function readPref<K extends keyof Prefs>(k: K): Prefs[K] {
  const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY(k));
  return (raw === null ? DEFAULTS[k] : JSON.parse(raw)) as Prefs[K];
}

export function usePref<K extends keyof Prefs>(k: K) {
  // Strings are compared by value, so snapshots stay stable between renders.
  const value = useSyncExternalStore(subscribe, () => JSON.stringify(readPref(k)), () => JSON.stringify(DEFAULTS[k]));
  const set = useCallback((v: Prefs[K]) => {
    localStorage.setItem(KEY(k), JSON.stringify(v));
    listeners.forEach((l) => l());
  }, [k]);
  return [JSON.parse(value) as Prefs[K], set] as const;
}
