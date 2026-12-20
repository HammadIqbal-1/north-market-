import { afterEach, describe, expect, it, vi } from "vitest";
import { logout } from "./auth";

afterEach(() => vi.unstubAllGlobals());

describe("logout", () => {
  it("says true when the server ended the session", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
    expect(await logout()).toBe(true);
  });
  it("says false when the request fails, so the caller can tell the person the server session may still be open", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await logout()).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    expect(await logout()).toBe(false);
  });
});
