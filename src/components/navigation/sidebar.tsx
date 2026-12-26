import { Logo } from "@/components/brand/logo";
import { AccountCard } from "@/components/layout/account-card";
import { navFor } from "@/lib/permissions/nav";
import type { Role } from "@/types/inventory";
import { NavLink } from "./nav-link";
import { RefundBadge } from "./refund-badge";

/** Desktop navigation: one flat level inside labelled groups, nothing critical at the bottom. */
export function Sidebar({ role }: { role: Role }) {
  return (
    <aside className="hidden w-64 shrink-0 flex-col bg-chrome text-chrome-foreground md:flex">
      <div className="px-4 pt-5 pb-3">
        <Logo />
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-6">
        {navFor(role).map((group) => (
          <div key={group.label} className="mt-5">
            <p className="px-3 pb-1.5 text-sm text-chrome-foreground/60">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <NavLink
                    href={href}
                    className="flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium text-chrome-foreground/80 transition-colors hover:bg-chrome-foreground/10 hover:text-chrome-foreground"
                    activeClassName="bg-chrome-foreground text-chrome hover:bg-chrome-foreground hover:text-chrome [&>svg]:text-maple"
                  >
                    <Icon aria-hidden className="size-5" />
                    {label}
                    {href === "/returns" && <RefundBadge className="ml-auto" />}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <AccountCard onDark className="border-t border-chrome-foreground/15 px-4 py-3" />
    </aside>
  );
}
