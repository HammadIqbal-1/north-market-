"use client";

import Image from "next/image";
import { useEffect, type ReactNode } from "react";
import { BottomNav } from "@/components/navigation/bottom-nav";
import { Sidebar } from "@/components/navigation/sidebar";
import { StatusPill } from "@/components/sync/status-pill";
import { seedDevData, seedHistory } from "@/db/seed";
import { useSession } from "@/features/auth/session";
import { WarehouseSwitcher } from "./warehouse-switcher";

export function AppShell({ children }: { children: ReactNode }) {
  const { role, name } = useSession();
  useEffect(() => void seedDevData().then(seedHistory), []);

  return (
    <div className="flex min-h-dvh">
      <Sidebar role={role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-none md:px-8">
          <Image src="/brand/north-app-icon.svg" alt="North Smart Houses" width={36} height={36} className="size-9 rounded-lg md:hidden" />
          <WarehouseSwitcher />
          <div className="ml-auto flex items-center gap-3">
            <StatusPill />
            <span className="hidden text-sm font-medium text-muted lg:block">{name}</span>
          </div>
        </header>
        <main id="main" className="flex-1 px-4 py-6 pb-28 md:px-8 md:pb-10">{children}</main>
      </div>
      <BottomNav role={role} />
    </div>
  );
}
