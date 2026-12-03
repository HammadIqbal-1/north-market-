"use client";

import { useEffect, useState } from "react";

export type Connection = "online" | "unstable" | "offline";

const PROBE_MS = 30_000;
const TIMEOUT_MS = 4_000;

async function probe(): Promise<Connection> {
  if (!navigator.onLine) return "offline";
  const start = performance.now();
  try {
    const res = await fetch("/api/health", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return "unstable";
    return performance.now() - start > 2_000 ? "unstable" : "online";
  } catch {
    // Browser says online but the API didn't answer in time.
    return navigator.onLine ? "unstable" : "offline";
  }
}

/** Verified connection state: browser hint + real API probe. */
export function useConnection(): Connection {
  const [state, setState] = useState<Connection>("online");

  useEffect(() => {
    let alive = true;
    const run = () => void probe().then((s) => alive && setState(s));
    run();
    const timer = setInterval(run, PROBE_MS);
    window.addEventListener("online", run);
    window.addEventListener("offline", run);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("online", run);
      window.removeEventListener("offline", run);
    };
  }, []);

  return state;
}
