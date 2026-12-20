"use client";

import { useEffect } from "react";
import { db } from "@/db/local-db";
import { signOut } from "@/features/auth/session";
import { recoverInterrupted, syncNow } from "./engine";

/**
 * Starts syncing and keeps it going: at startup, shortly after any change is queued, when the browser comes back online,
 * and once a minute while the page is visible. `enabled` is false until the server has confirmed who is signed in.
 */
export function useSync(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The server said 401: the session is gone, so sign this device out (the server decides, never the local cache).
    const run = () => void syncNow().then((o) => { if (o === "signed-out") signOut(); }, () => undefined);
    const soon = () => { clearTimeout(timer); timer = setTimeout(run, 400); }; // after the write's transaction has committed
    void recoverInterrupted().then(run, () => undefined);
    window.addEventListener("online", run);
    db.outbox.hook("creating", soon);
    const every = setInterval(() => { if (document.visibilityState === "visible") run(); }, 60_000);
    return () => {
      clearTimeout(timer);
      clearInterval(every);
      window.removeEventListener("online", run);
      db.outbox.hook("creating").unsubscribe(soon);
    };
  }, [enabled]);
}
