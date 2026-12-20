import { describe, expect, it } from "vitest";
import { config } from "./proxy";

describe("proxy matcher", () => {
  it("has no header exemptions, so a request cannot skip the cookie gate by sending a prefetch header", () => {
    for (const m of config.matcher) expect(m).not.toHaveProperty("missing");
  });
});
