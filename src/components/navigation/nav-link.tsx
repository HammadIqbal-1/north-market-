"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const RESET = "north:nav-reset";
/** Clicking the menu item of the screen you are already on does not remount it, so screens with inner views (a bill, a slip) listen and go back to their start. */
export function useNavReset(fn: () => void) {
  useEffect(() => {
    window.addEventListener(RESET, fn);
    return () => window.removeEventListener(RESET, fn);
  }, [fn]);
}

export function NavLink({ href, exact, className, activeClassName, children }: { href: string; exact?: boolean; className?: string; activeClassName: string; children: ReactNode }) {
  const path = usePathname();
  const active = exact ? path === href : path.startsWith(href);
  return (
    <Link href={href} onClick={() => { if (path === href) window.dispatchEvent(new Event(RESET)); }} aria-current={active ? "page" : undefined} className={cn(className, active && activeClassName)}>
      {children}
    </Link>
  );
}
