import type { Role } from "@/types/inventory";

export interface ServerUser { id: string; name: string; email: string; role: Role; warehouseIds: string[] }

/** Message is safe to show to the person using the app. */
export class ApiError extends Error {}

async function post<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError("You're offline. Connect to the internet to do this.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? "Something went wrong. Try again.");
  return json as T;
}

export const registerAdmin = (name: string, email: string, password: string) => post<{ ok: true }>("/api/auth/register", { name, email, password });
export const verifySignup = (email: string, code: string) => post<{ user: ServerUser }>("/api/auth/verify", { purpose: "signup", email, code });
