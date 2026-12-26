"use client";

import { RouteSkeleton } from "@/components/ui/route-skeletons";
import { LogoMark } from "@/components/brand/logo";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { BottomNav } from "@/components/navigation/bottom-nav";
import { Sidebar } from "@/components/navigation/sidebar";
import { StatusPill } from "@/components/sync/status-pill";
import { signIn, signOut, useSession, useSignedIn } from "@/features/auth/session";
import { NotificationBell } from "@/components/navigation/notification-bell";
import { useSync } from "@/features/sync/use-sync";
import { fetchMe, logout } from "@/lib/api/auth";
import { adoptAccount } from "@/db/repositories/users";
import { allowed, homeFor } from "@/lib/permissions/nav";
import type { Role } from "@/types/inventory";
import { WarehouseSwitcher } from "./warehouse-switcher";

const noSubscribe = () => () => {};

export function AppShell({ children, initialRole }: { children: ReactNode; initialRole?: Role }) {
  // False on the server and during hydration, true once the browser has read the saved session. Until then useSession() can only give
  // the lowest role (the salesman menu on every reload), so the server's role hint is used for the menu instead.
  const known = useSyncExternalStore(noSubscribe, () => true, () => false);
  const session = useSession();
  const role = known ? session.role : (initialRole ?? session.role);
  const name = session.name;
  const router = useRouter();
  const signedIn = useSignedIn();
  useEffect(() => { if (!signedIn) router.replace("/login"); }, [signedIn, router]);
  // The server decides who is signed in and with which role. localStorage is only a display cache, so a stale or hand-edited
  // value is replaced (or cleared) as soon as the server can be reached. Offline, the cached value carries on.
  // Nothing from the app is shown until that check has answered (or failed offline), so a stale cache never flashes the dashboard.
  const [checked, setChecked] = useState(false);
  useSync(signedIn && checked);
  useEffect(() => {
    if (!signedIn) return;
    // adoptAccount, not a bare signIn: when the server cookie belongs to someone else (a refused switch on the login screen leaves
    // it set), their data must not be shown, nor A's unsent outbox pushed under them. A refusal ends that server session too.
    fetchMe()
      .then(async (u) => {
        if (!u) return signOut();
        try { signIn(await adoptAccount(u)); } catch { await logout(); signOut(); }
      }, () => undefined)
      .finally(() => setChecked(true));
  }, [signedIn]);
  // Desktop scrolls this pane, not the page, so a new screen must start at the top itself.
  const pane = useRef<HTMLElement>(null);
  const path = usePathname();
  useEffect(() => {
    pane.current?.scrollTo(0, 0);
  }, [path]);
  // A screen this role may not use sends them home instead of showing a half-empty page. This only tidies the UI: the server checks the role again on every data API.
  const ok = allowed(role, path);
  // Only while signed in: after sign-out the role falls back to the lowest one, and redirecting that "role" home would beat the /login redirect.
  useEffect(() => {
    if (signedIn && checked && !ok) router.replace(homeFor(role)); // not before the server has confirmed the role, or a reload lands everyone on the salesman's home
  }, [signedIn, checked, ok, role, router]);

  // Signed out: drop the whole frame at once. Otherwise a slow /login (3G) leaves the lowest role's menu, Sales included, on screen.
  if (!signedIn) return <div className="grid min-h-dvh place-items-center"><LogoMark /></div>;

  return (
    <div className="flex min-h-dvh md:h-dvh md:overflow-hidden print:h-auto print:overflow-visible">
      <Sidebar role={role} />
      <div className="flex min-w-0 flex-1 flex-col md:min-h-0">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-none md:px-8">
          <LogoMark className="md:hidden" />
          <WarehouseSwitcher />
          <div className="ml-auto flex items-center gap-3">
            <StatusPill />
            {role === "warehouse" && <NotificationBell />}
            <span className="hidden text-sm font-medium text-muted lg:block">{name}</span>
          </div>
        </header>
        <main ref={pane} id="main" className="flex-1 px-4 md:overflow-y-auto print:overflow-visible py-6 pb-28 md:px-8 md:pb-10">{ok && signedIn && checked ? children : <RouteSkeleton path={path} />}</main>
      </div>
      <BottomNav role={role} />
    </div>
  );
}
