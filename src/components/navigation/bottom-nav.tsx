import { Ellipsis } from "lucide-react";
import { navFor } from "@/lib/permissions/nav";
import type { Role } from "@/types/inventory";
import { NavLink } from "./nav-link";
import { RefundBadge } from "./refund-badge";

/** Mobile tab bar: four labelled tabs + More. Always visible so people know where they are. */
export function BottomNav({ role }: { role: Role }) {
  const tabs = navFor(role).flatMap((g) => g.items).filter((i) => i.primary?.includes(role));
  const item = "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 text-xs font-medium text-muted";
  const active = "text-ink [&_svg]:text-maple";
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      {tabs.map(({ href, label, icon: Icon }) => (
        <NavLink key={href} href={href} className={item} activeClassName={active}>
          <Icon aria-hidden className="size-6" />
          {label}
        </NavLink>
      ))}
      <NavLink href="/more" className={item} activeClassName={active}>
        <span className="relative">
          <Ellipsis aria-hidden className="size-6" />
          <RefundBadge className="absolute -top-2 left-4" />
        </span>
        More
      </NavLink>
    </nav>
  );
}
