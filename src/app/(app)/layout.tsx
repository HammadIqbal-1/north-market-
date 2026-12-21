import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import type { Role } from "@/types/inventory";

export default async function AppLayout({ children }: { children: ReactNode }) {
  // The browser's saved session isn't visible to the server, so a reload used to draw the lowest role's menu until JS ran.
  // This cookie is a display hint only (the real session is still checked by every API and by AppShell).
  const hint = (await cookies()).get("ns_role")?.value;
  const initialRole: Role | undefined = hint === "owner" || hint === "warehouse" ? hint : undefined;
  return <AppShell initialRole={initialRole}>{children}</AppShell>;
}
