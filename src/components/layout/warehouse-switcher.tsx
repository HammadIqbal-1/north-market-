"use client";

import { ChevronDown, Warehouse } from "lucide-react";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";

export function WarehouseSwitcher() {
  const { warehouses, active, select, loading } = useActiveWarehouse();
  return (
    <label className="relative inline-flex h-11 min-w-0 items-center gap-2 rounded-lg border border-border bg-surface pr-9 pl-3 text-sm font-semibold">
      <Warehouse aria-hidden className="size-4 shrink-0 text-muted" />
      <span className="sr-only">Active warehouse</span>
      <select
        value={active?.id ?? ""}
        onChange={(e) => select(e.target.value)}
        disabled={loading || warehouses.length === 0}
        className="min-w-0 cursor-pointer appearance-none bg-transparent py-2 pr-2 outline-none after:absolute"
      >
        {warehouses.length === 0 && <option value="">No warehouses yet</option>}
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>{w.name}</option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 size-4 text-muted" />
    </label>
  );
}
