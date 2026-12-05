"use client";

import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { BottomNav } from "@/components/navigation/bottom-nav";
import { Sidebar } from "@/components/navigation/sidebar";
import { StatusPill } from "@/components/sync/status-pill";
import { db } from "@/db/local-db";
import { seedDevData, seedHistory } from "@/db/seed";
import { useSession } from "@/features/auth/session";
import { allowed, homeFor } from "@/lib/permissions/nav";
import { WarehouseSwitcher } from "./warehouse-switcher";

export function AppShell({ children }: { children: ReactNode }) {
  const { role, name } = useSession();
  const router = useRouter();
  useEffect(() => {
    // A device with no accounts is a new install: start with the welcome screen.
    void seedDevData().then(seedHistory).then(() => db.users.count()).then((n) => { if (n === 0) router.replace("/login"); });
  }, [router]);
  // Desktop scrolls this pane, not the page, so a new screen must start at the top itself.
  const pane = useRef<HTMLElement>(null);
  const path = usePathname();
  useEffect(() => {
    pane.current?.scrollTo(0, 0);
  }, [path]);
  // A screen this role may not use sends them home instead of showing a half-empty page. The server enforces the same rule.
  const ok = allowed(role, path);
  useEffect(() => {
    if (!ok) router.replace(homeFor(role));
  }, [ok, role, router]);

  return (
    <div className="flex min-h-dvh md:h-dvh md:overflow-hidden print:h-auto print:overflow-visible">
      <Sidebar role={role} />
      <div className="flex min-w-0 flex-1 flex-col md:min-h-0">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-none md:px-8">
          <Image src="/brand/north-app-icon.svg" alt="North Smart Houses" width={36} height={36} className="size-9 rounded-lg md:hidden" />
          <WarehouseSwitcher />
          <div className="ml-auto flex items-center gap-3">
            <StatusPill />
            <span className="hidden text-sm font-medium text-muted lg:block">{name}</span>
          </div>
        </header>
        <main ref={pane} id="main" className="flex-1 px-4 md:overflow-y-auto print:overflow-visible py-6 pb-28 md:px-8 md:pb-10">{ok ? children : null}</main>
      </div>
      <BottomNav role={role} />
    </div>
  );
}
