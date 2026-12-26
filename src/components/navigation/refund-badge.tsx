"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { waitingReturns } from "@/db/repositories/returns";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/utils";

/** How many refund requests are waiting. Admins only, and nothing at zero. */
export function RefundBadge({ className }: { className?: string }) {
  const { role } = useSession();
  const count = useLiveQuery(async () => (await waitingReturns()).length, []);
  if (role !== "owner" || !count) return null;
  return (
    <span className={cn("grid h-5 min-w-5 place-items-center rounded-full bg-maple px-1.5 text-xs font-bold text-white tabular-nums", className)}>
      {count}<span className="sr-only"> refunds waiting for approval</span>
    </span>
  );
}
