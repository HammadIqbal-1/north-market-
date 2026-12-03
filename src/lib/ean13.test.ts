import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createZxingDecoder } from "./barcode-decoder";
import { ean13CheckDigit, ean13Modules, generateInternalEan, isValidEan13 } from "./ean13";

it("encodes EAN-13 correctly", () => {
  expect(ean13CheckDigit("400638133393")).toBe(1); // 4006381333931 is a real, published EAN-13
  expect(isValidEan13("4006381333931")).toBe(true);
  expect(isValidEan13("4006381333932")).toBe(false);
  const m = ean13Modules("4006381333931");
  expect(m).toHaveLength(95);
  expect(m.startsWith("101")).toBe(true);
});

it("generates valid internal EANs", () => {
  for (let i = 0; i < 50; i++) expect(isValidEan13(generateInternalEan())).toBe(true);
  expect(generateInternalEan()[0]).toBe("2");
});

it("zxing decoder reads a rendered EAN-13 frame (full decode pipeline, wasm from disk)", async () => {
  const code = "4006381333931";
  const scale = 4, quiet = 10, h = 120;
  const modules = "0".repeat(quiet) + ean13Modules(code) + "0".repeat(quiet);
  const width = modules.length * scale;
  const data = new Uint8ClampedArray(width * h * 4).fill(255);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < width; x++)
      if (modules[Math.floor(x / scale)] === "1") data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  const wasmBinary = readFileSync("public/vendor/zxing_reader.wasm");
  const decode = await createZxingDecoder({ wasmBinary } as never);
  expect(await decode({ data, width, height: h, colorSpace: "srgb" } as ImageData)).toBe(code);
});
