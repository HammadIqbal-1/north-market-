import type { Role } from "@/types/inventory";

export interface ServerUser { id: string; name: string; email: string; role: Role; warehouseIds: string[] }

/** Message is safe to show to the person using the app. */
export class ApiError extends Error {}

/** One JSON call to our own API. Errors carry the server's safe message; a failed fetch means "offline". */
export async function send<T>(method: string, url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError("You're offline. Connect to the internet to do this.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? "Something went wrong. Try again.");
  return json as T;
}

const post = <T>(url: string, body: unknown) => send<T>("POST", url, body);

export const registerAdmin = (name: string, email: string, password: string) => post<{ ok: true }>("/api/auth/register", { name, email, password });
export const verifySignup = (email: string, code: string, password: string) => post<{ user: ServerUser }>("/api/auth/verify", { purpose: "signup", email, code, password });
export interface JoinResult { user: ServerUser & { jobTitle: string; invitedByName: string; joinedAt: number }; warehouses: { id: string; name: string }[] }
/** A person an admin invited: the emailed code plus the password they choose. Signs them in. */
export const joinWithCode = (email: string, code: string, password: string) => post<JoinResult>("/api/auth/join", { email, code, password });
export const login = (email: string, password: string) => post<{ user: ServerUser } | { otp: true }>("/api/auth/login", { email, password });
export const verifyLogin = (email: string, code: string) => post<{ user: ServerUser }>("/api/auth/verify", { purpose: "new-device", email, code });
/** True when the server ended the session. False means it may still be open (offline or an error): the caller must say so. */
export const logout = (): Promise<boolean> => post("/api/auth/logout", {}).then(() => true, () => false);

/** null means the server says nobody is signed in on this device (401). Network failure throws, so offline work carries on. */
export async function fetchMe(): Promise<ServerUser | null> {
  let res: Response;
  try { res = await fetch("/api/auth/me", { cache: "no-store" }); } catch { throw new ApiError("offline"); }
  if (res.status === 401) return null;
  if (!res.ok) throw new ApiError("Could not check the sign-in.");
  return (await res.json()).user as ServerUser;
}

export const requestReset = (email: string) => post<{ ok: true }>("/api/auth/reset", { email });
export const confirmReset = (email: string, code: string, password: string) => post<{ user: ServerUser }>("/api/auth/reset/confirm", { email, code, password });
