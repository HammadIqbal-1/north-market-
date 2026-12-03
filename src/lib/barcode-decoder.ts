import type { ZXingModuleOverrides } from "zxing-wasm/reader";

export type FrameDecoder = (frame: ImageData) => Promise<string | undefined>;

// Retail + warehouse formats. Names are zxing-wasm's.
const FORMATS = ["EAN13", "EAN8", "UPCA", "UPCE", "Code128", "Code39", "QRCode"] as const;

/**
 * Pure-WASM decoder for browsers without BarcodeDetector (Safari/iOS, Firefox, Linux Chrome).
 * The .wasm is served from our own origin (/vendor, copied from node_modules at build) — never a CDN — so it works offline.
 */
export async function createZxingDecoder(overrides?: ZXingModuleOverrides): Promise<FrameDecoder> {
  const { readBarcodes, prepareZXingModule } = await import("zxing-wasm/reader");
  await prepareZXingModule({
    overrides: overrides ?? { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? "/vendor/zxing_reader.wasm" : prefix + path) },
    fireImmediately: true,
  });
  return async (frame) => (await readBarcodes(frame, { formats: [...FORMATS], tryHarder: true, maxNumberOfSymbols: 1 }))[0]?.text;
}
