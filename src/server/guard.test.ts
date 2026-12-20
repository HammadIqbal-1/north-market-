import { expect, it, vi } from "vitest";
import { guardRequest } from "./guard";
import { clientIp } from "./ip";

const post = (h: Record<string, string>) => new Request("http://app.test/api/x", { method: "POST", headers: { host: "app.test", "content-type": "application/json", ...h } });

it("writes need a same-site marker and JSON", () => {
  expect(() => guardRequest(post({ "sec-fetch-site": "same-origin" }))).not.toThrow();
  expect(() => guardRequest(post({ origin: "http://app.test" }))).not.toThrow();
  expect(() => guardRequest(post({ "sec-fetch-site": "cross-site" }))).toThrow();
  expect(() => guardRequest(post({ origin: "https://evil.example" }))).toThrow();
  expect(() => guardRequest(post({ origin: "null" }))).toThrow();
  expect(() => guardRequest(post({}))).toThrow(); // neither header: not a browser on our page
  expect(() => guardRequest(post({ "sec-fetch-site": "same-origin", "content-type": "text/plain" }))).toThrow();
  expect(() => guardRequest(new Request("http://app.test/api/x"))).not.toThrow(); // GET is not guarded
});

it("client ip prefers platform headers (on Vercel), then the last forwarded entry", () => {
  vi.stubEnv("VERCEL", "1"); // off Vercel the platform headers are ignored: see ip.test.ts
  const ip = (h: Record<string, string>) => clientIp(new Request("http://x", { headers: h }));
  expect(ip({ "x-vercel-forwarded-for": "1.1.1.1", "x-forwarded-for": "6.6.6.6, 2.2.2.2" })).toBe("1.1.1.1");
  expect(ip({ "x-real-ip": "3.3.3.3", "x-forwarded-for": "6.6.6.6, 2.2.2.2" })).toBe("3.3.3.3");
  expect(ip({ "x-forwarded-for": "6.6.6.6, 2.2.2.2" })).toBe("2.2.2.2"); // the forged first entry is ignored
  expect(ip({})).toBe("unknown");
  vi.unstubAllEnvs();
});
