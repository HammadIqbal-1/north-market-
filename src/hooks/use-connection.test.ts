import { describe, expect, it } from "vitest";
import { classify } from "./use-connection";

describe("connection state", () => {
  it("is offline when the browser says so, whatever the probe did", () => {
    expect(classify({ onLine: false, ok: true, ms: 50 })).toBe("offline");
  });
  it("is online for a quick answer", () => {
    expect(classify({ onLine: true, ok: true, ms: 300 })).toBe("online");
  });
  it("is slow when the server answers but takes over 1.5 seconds", () => {
    expect(classify({ onLine: true, ok: true, ms: 1600 })).toBe("slow");
  });
  it("is unstable when the browser thinks it is online but the server does not answer", () => {
    expect(classify({ onLine: true, ok: false, ms: 4000 })).toBe("unstable");
  });
});
