"use client";

import { PageHero } from "@/components/ui/page-hero";
import Link from "next/link";
import { RefundBadge } from "@/components/navigation/refund-badge";
import { AccountCard } from "@/components/layout/account-card";
import { useSession } from "@/features/auth/session";
import { navFor } from "@/lib/permissions/nav";

export default function More() {
  const { role } = useSession();
  return (
    <div className="mx-auto max-w-xl">
      <PageHero title="More" />
      <AccountCard className="mt-4 card p-3" />
      {navFor(role).map((g) => (
        <section key={g.label} className="mt-6">
          <h2 className="pb-2 text-sm text-muted">{g.label}</h2>
          <ul className="divide-y divide-border overflow-hidden card">
            {g.items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className="flex min-h-14 items-center gap-3 px-4 font-medium">
                  <Icon aria-hidden className="size-5 text-muted" />
                  {label}
                  {href === "/returns" && <RefundBadge className="ml-auto" />}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
