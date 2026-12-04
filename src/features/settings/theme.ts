"use client";

import { useCallback, useSyncExternalStore } from "react";

const KEY = "north.theme"; // "dark" | "light"; unset = follow the device
const listeners = new Set<() => void>();
const dark = () => (localStorage.getItem(KEY) ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
const apply = () => document.documentElement.classList.toggle("dark", dark());

/** Runs in <head> before first paint so a dark device never flashes light. Keep in step with `dark()`. */
export const THEME_INIT = `try{var t=localStorage.getItem("${KEY}");if(t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.classList.add("dark")}catch(e){}`;

function subscribe(cb: () => void) {
  listeners.add(cb);
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => { apply(); cb(); };
  mq.addEventListener("change", onChange);
  return () => { listeners.delete(cb); mq.removeEventListener("change", onChange); };
}

export function useDarkMode() {
  const isDark = useSyncExternalStore(subscribe, dark, () => false);
  const set = useCallback((on: boolean) => {
    localStorage.setItem(KEY, on ? "dark" : "light");
    apply();
    listeners.forEach((l) => l());
  }, []);
  return [isDark, set] as const;
}
