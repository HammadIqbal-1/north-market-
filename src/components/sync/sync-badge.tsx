import { CircleCheck, Clock, RefreshCw, TriangleAlert } from "lucide-react";
import type { SyncState } from "@/types/inventory";
import { cn } from "@/lib/utils";

const MAP = {
  pending: { Icon: Clock, label: "Saved on this device", tone: "text-terracotta" },
  syncing: { Icon: RefreshCw, label: "Syncing", tone: "text-ink" },
  synced: { Icon: CircleCheck, label: "Synced", tone: "text-success" },
  failed: { Icon: TriangleAlert, label: "Needs attention", tone: "text-maple" },
} as const;

/** Local save and server sync are different things — never show pending work as synced. */
export function SyncBadge({ state, className }: { state: SyncState; className?: string }) {
  const { Icon, label, tone } = MAP[state];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium", tone, className)}>
      <Icon aria-hidden className={cn("size-4", state === "syncing" && "motion-safe:animate-spin")} />
      {label}
    </span>
  );
}
