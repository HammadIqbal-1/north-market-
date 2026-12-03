import type { Role } from "@/types/inventory";

export interface Session {
  id: string;
  name: string;
  role: Role;
}

// ponytail: stub until the auth phase (API session + cached identity for offline). Flip role to test warehouse nav.
export const useSession = (): Session => ({ id: "owner-1", name: "Owner", role: "owner" });
