"use client";

import { useEffect, useState } from "react";

export type Connection = "online" | "slow" | "unstable" | "offline";

const PROBE_MS = 30_000; // while all is well
const RECHECK_MS = 5_000; // while it is not, so "back online" shows within seconds
const TIMEOUT_MS = 4_000;
const SLOW_MS = 1_500;

/** The rule that turns one probe into a state. Offline wins; an answer is slow when late; no answer while "online" is unstable. */
export function classify({ onLine, ok, ms }: { onLine: boolean; ok: boolean; ms: number }): Connection {
  if (!onLine) return "offline";
  if (!ok) return "unstable";
  return ms > SLOW_MS ? "slow" : "online";
}

async function probe(): Promise<Connection> {
  const start = performance.now();
  let ok = false;
  if (navigator.onLine) {
    try {
      ok = (await fetch("/api/health", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) })).ok;
    } catch { /* no answer in time */ }
  }
  return classify({ onLine: navigator.onLine, ok, ms: performance.now() - start });
}

/** Verified connection state: browser hint + real API probe. */
export function useConnection(): Connection {
  const [state, setState] = useState<Connection>("online");

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = () => {
      clearTimeout(timer);
      void probe().then((s) => {
        if (!alive) return;
        setState(s);
        timer = setTimeout(run, s === "online" ? PROBE_MS : RECHECK_MS);
      });
    };
    run();
    window.addEventListener("online", run);
    window.addEventListener("offline", run);
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener("online", run);
      window.removeEventListener("offline", run);
    };
  }, []);

  return state;
}
