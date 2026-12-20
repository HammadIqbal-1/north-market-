import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "./proxy";

const visit = (path: string) => proxy(new NextRequest(`http://localhost${path}`)).headers.get("location");

describe("proxy matcher", () => {
  it("has no header exemptions, so a request cannot skip the cookie gate by sending a prefetch header", () => {
    for (const m of config.matcher) expect(m).not.toHaveProperty("missing");
  });
  it("lets a signed-out visitor open the sign-in pages, including the invite page, and nothing else", () => {
    for (const p of ["/login", "/signup", "/forgot", "/join"]) expect(visit(p), p).toBeNull();
    for (const p of ["/dashboard", "/sales", "/users"]) expect(visit(p), p).toContain("/login");
  });
});
