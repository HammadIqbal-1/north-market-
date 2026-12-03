import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createZxingDecoder } from "./barcode-decoder";
import { code128Modules } from "./code128";

/** Render modules as a black-on-white frame, like a camera would see a printed slip. */
function frame(modules: string, scale = 3, quiet = 10, h = 100) {
  const m = "0".repeat(quiet) + modules + "0".repeat(quiet);
  const width = m.length * scale;
  const data = new Uint8ClampedArray(width * h * 4).fill(255);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < width; x++) if (m[Math.floor(x / scale)] === "1") data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return { data, width, height: h, colorSpace: "srgb" } as ImageData;
}

it("has the right shape: start, character and check are 11 modules each, the stop is 13", () => {
  expect(code128Modules("A")).toHaveLength(3 * 11 + 13);
  expect(code128Modules("S-WH1-0001")).toHaveLength(12 * 11 + 13);
});

it("rejects characters outside printable ASCII", () => {
  expect(() => code128Modules("é")).toThrow(RangeError);
});

it("decodes back to the same text, covering every printable character (full zxing pipeline)", async () => {
  const decode = await createZxingDecoder({ wasmBinary: readFileSync("public/vendor/zxing_reader.wasm") } as never);
  const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
  // Bill numbers first, then the whole character set in chunks so a wrong table row can't hide.
  const samples = ["S-WH1-0001", "P-WH2-0123", ...all.match(/.{1,19}/g)!.map((s) => s.trim() || "x")];
  for (const s of samples) expect(await decode(frame(code128Modules(s)))).toBe(s);
});
