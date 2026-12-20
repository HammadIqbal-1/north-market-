import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "./ip";

const req = (h: Record<string, string>) => new Request("http://x/api", { headers: h });
afterEach(() => vi.unstubAllEnvs());

describe("clientIp", () => {
  it("off Vercel, ignores headers a client can write itself", () => {
    vi.stubEnv("VERCEL", "");
    expect(clientIp(req({ "x-real-ip": "1.1.1.1" }))).toBe("unknown");
    expect(clientIp(req({ "x-vercel-forwarded-for": "2.2.2.2" }))).toBe("unknown");
  });
  it("off Vercel, still uses the last x-forwarded-for entry, the one our own proxy appended", () => {
    vi.stubEnv("VERCEL", "");
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 3.3.3.3" }))).toBe("3.3.3.3");
  });
  it("on Vercel, trusts the headers Vercel sets", () => {
    vi.stubEnv("VERCEL", "1");
    expect(clientIp(req({ "x-vercel-forwarded-for": "2.2.2.2, 9.9.9.9" }))).toBe("2.2.2.2");
    expect(clientIp(req({ "x-real-ip": "1.1.1.1" }))).toBe("1.1.1.1");
  });
});
