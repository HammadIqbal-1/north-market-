"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CircleCheck, Clock, CloudOff, RefreshCw, TriangleAlert, WifiOff } from "lucide-react";
import { useConnection } from "@/hooks/use-connection";
import { db } from "@/db/local-db";
import { cn } from "@/lib/utils";

/** Persistent, non-blocking status. Copy follows docs/frontend.md §6. Never blocks local work. */
export function StatusPill({ className }: { className?: string }) {
  const connection = useConnection();
  const counts = useLiveQuery(async () => {
    const [pending, syncing, failed] = await Promise.all([
      db.outbox.where("state").equals("pending").count(),
      db.outbox.where("state").equals("syncing").count(),
      db.outbox.where("state").equals("failed").count(),
    ]);
    return { pending, syncing, failed };
  }, []);
  const pending = counts?.pending ?? 0;
  const syncing = counts?.syncing ?? 0;
  const failed = counts?.failed ?? 0;

  const s =
    failed > 0
      ? { Icon: TriangleAlert, tone: "bg-maple text-on-accent", label: `${failed} couldn't sync`, hint: "Some changes couldn't sync. Review the affected transactions." }
      : connection === "offline"
        ? { Icon: WifiOff, tone: "bg-terracotta text-on-accent", label: "Offline", hint: "You're offline. Changes are saved on this device and will sync when you're connected." }
        : connection === "unstable"
          ? { Icon: CloudOff, tone: "bg-terracotta text-on-accent", label: "Unstable", hint: "Connection is unstable. Your changes are saved locally; syncing may be delayed." }
          : syncing > 0
            ? { Icon: RefreshCw, tone: "bg-ink text-sand", label: `Syncing ${syncing}`, hint: `Syncing ${syncing} pending ${syncing === 1 ? "change" : "changes"}...` }
            : pending > 0
              ? { Icon: Clock, tone: "bg-sand text-ink ring-1 ring-ink/25", label: `${pending} to sync`, hint: `${pending} ${pending === 1 ? "change is" : "changes are"} saved on this device and waiting to sync.` }
              : { Icon: CircleCheck, tone: "bg-success text-on-accent", label: "Synced", hint: "All changes synced." };

  return (
    <div
      role="status"
      aria-live="polite"
      title={s.hint}
      className={cn("inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold", s.tone, className)}
    >
      <s.Icon aria-hidden className={cn("size-4", s.Icon === RefreshCw && "motion-safe:animate-spin")} />
      <span>{s.label}</span>
      <span className="sr-only">{s.hint}</span>
    </div>
  );
}
