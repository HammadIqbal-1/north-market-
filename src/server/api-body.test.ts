import { describe, expect, it } from "vitest";
import "../../test/server-only";
import { readJson } from "@/server/api";

const post = (body: string | ReadableStream<Uint8Array>, headers: Record<string, string> = {}) =>
  new Request("http://x/api", { method: "POST", body, headers, ...(typeof body === "string" ? {} : { duplex: "half" }) } as RequestInit);

describe("readJson size cap", () => {
  it("counts bytes, not characters", async () => {
    // 60k two-byte characters is 120 KB: over the 100 KB cap although text.length is 60k
    const big = JSON.stringify({ a: "é".repeat(60_000) });
    await expect(readJson(post(big))).rejects.toMatchObject({ status: 413 });
  });

  it("stops a chunked body with no content-length once it passes the cap", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled++;
        c.enqueue(new TextEncoder().encode("x".repeat(50_000)));
        if (pulled > 200) c.close();
      },
    });
    await expect(readJson(post(stream))).rejects.toMatchObject({ status: 413 });
    expect(pulled).toBeLessThan(10);
  });

  it("still parses a normal body", async () => {
    await expect(readJson(post('{"ok":1}'))).resolves.toEqual({ ok: 1 });
  });
});
