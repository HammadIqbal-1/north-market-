"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { signOut, useSession } from "@/features/auth/session";
import { logout } from "@/lib/api/auth";
import { ROLE_LABEL } from "@/lib/permissions/permissions";
import { cn } from "@/lib/utils";

/** Who is signed in on this device, with the way out. `onDark` is for the always-navy sidebar. */
export function AccountCard({ onDark, className }: { onDark?: boolean; className?: string }) {
  const { name, role } = useSession();
  const router = useRouter();
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{name}</p>
        <p className={cn("text-xs", onDark ? "text-chrome-foreground/60" : "text-muted")}>{ROLE_LABEL[role]}</p>
      </div>
      <button
        type="button"
        onClick={() => { void logout(); signOut(); router.replace("/login"); }}
        className={cn("inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium", onDark ? "text-chrome-foreground/80 hover:bg-chrome-foreground/10" : "border border-border bg-surface")}
      >
        <LogOut aria-hidden className="size-4" />Sign out
      </button>
    </div>
  );
}
