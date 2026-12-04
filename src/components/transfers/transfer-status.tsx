import { Ban, FileText, PackageCheck, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TransferStatus } from "@/types/inventory";

const MAP = {
  draft: { Icon: FileText, label: "Draft", tone: "bg-sand text-ink ring-1 ring-ink/20" },
  dispatched: { Icon: Truck, label: "In transit", tone: "bg-terracotta text-on-accent" },
  received: { Icon: PackageCheck, label: "Received", tone: "bg-success text-on-accent" },
  cancelled: { Icon: Ban, label: "Cancelled", tone: "bg-ink/10 text-muted" },
} as const;

/** Icon + text, never colour alone. "In transit" = dispatched but not yet confirmed by the destination. */
export function TransferStatusBadge({ status, className }: { status: TransferStatus; className?: string }) {
  const { Icon, label, tone } = MAP[status];
  return (
    <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold", tone, className)}>
      <Icon aria-hidden className="size-4" />
      {label}
    </span>
  );
}
