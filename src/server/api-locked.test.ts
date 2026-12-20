import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// Every API must be built with route() (locked) or publicRoute() (open). Adding a public API means editing this list on purpose.
const PUBLIC = ["auth/join", "auth/login", "auth/logout", "auth/register", "auth/reset", "auth/reset/confirm", "auth/verify"];
const EXEMPT = ["health"]; // plain reachability probe: no data, no database

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name === "route.ts" ? [join(dir, e.name)] : []));

test("every API route is locked unless it is on the public list", () => {
  const root = join(process.cwd(), "src/app/api");
  for (const f of files(root)) {
    const name = f.slice(root.length + 1, -"/route.ts".length);
    if (EXEMPT.includes(name)) continue;
    const src = readFileSync(f, "utf8");
    expect(src, `${name} must use route() or publicRoute() from @/server/api`).toMatch(/\b(route|publicRoute)\(/);
    const isPublic = /\bpublicRoute\(/.test(src);
    expect(isPublic, `${name} is open to the internet but not on the PUBLIC list`).toBe(PUBLIC.includes(name));
    for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
      if (new RegExp(`export (async )?function ${m}\\b`).test(src)) throw new Error(`${name}: ${m} is a bare function, wrap it in route()`);
    }
  }
});
