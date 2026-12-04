"use client";

import type { ReactNode } from "react";
import { useSession } from "@/features/auth/session";

/** Friendly stop for screens meant for owners. Hiding is only a convenience: the server still enforces access. */
export function OwnerOnly({ children }: { children: ReactNode }) {
  const { role } = useSession();
  if (role === "owner") return children;
  return (
    <div className="mx-auto max-w-md pt-16 text-center">
      <h1 className="text-2xl font-extrabold">Owners only</h1>
      <p className="mt-2 text-muted">Ask an owner if you need something changed here.</p>
    </div>
  );
}
