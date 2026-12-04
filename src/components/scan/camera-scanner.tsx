"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { createZxingDecoder } from "@/lib/barcode-decoder";

// BarcodeDetector isn't in lib.dom yet.
interface Detector { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }
declare global {
  interface Window { BarcodeDetector?: { new (o?: { formats: string[] }): Detector } }
}

const noopSubscribe = () => () => {};
/** True where a camera can be opened (needs HTTPS or localhost). Safe for SSR. */
export const useCameraSupported = () => useSyncExternalStore(noopSubscribe, () => !!navigator.mediaDevices?.getUserMedia, () => false);

const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"];
const REPEAT_MS = 2000; // ignore the same code while the item is still in frame
const MAX_WIDTH = 960; // downscale frames before decoding; plenty for retail barcodes

type Detect = (video: HTMLVideoElement) => Promise<string | undefined>;

/** Native BarcodeDetector where the browser has it (fast, free); zxing WASM everywhere else. */
async function createDetect(): Promise<Detect> {
  try {
    if (window.BarcodeDetector) {
      const native = new window.BarcodeDetector({ formats: NATIVE_FORMATS });
      return async (v) => (await native.detect(v))[0]?.rawValue;
    }
  } catch {
    // Native detector present but unusable (e.g. unsupported formats) — fall through to WASM.
  }
  const decode = await createZxingDecoder();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  return (v) => {
    const k = Math.min(1, MAX_WIDTH / v.videoWidth);
    canvas.width = Math.round(v.videoWidth * k);
    canvas.height = Math.round(v.videoHeight * k);
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    return decode(ctx.getImageData(0, 0, canvas.width, canvas.height));
  };
}

/** Continuous camera scanning in a modal. Works in every browser with a camera (native detector or WASM fallback). */
export function CameraScanner({ open, onClose, onScan }: { open: boolean; onClose: () => void; onScan: (code: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [error, setError] = useState("");
  useEffect(() => { onScanRef.current = onScan; });

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!open) return void (d.open && d.close());
    if (!d.open) d.showModal();

    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    const last = { code: "", at: 0 };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (cancelled || !video.current) return stream.getTracks().forEach((t) => t.stop());
        video.current.srcObject = stream;
        await video.current.play();
        const detect = await createDetect();
        if (cancelled) return;
        let busy = false;
        timer = setInterval(async () => {
          if (busy || !video.current || video.current.readyState < 2) return;
          busy = true;
          const code = await detect(video.current).catch(() => undefined);
          busy = false;
          if (code && (code !== last.code || Date.now() - last.at > REPEAT_MS)) {
            last.code = code;
            last.at = Date.now();
            onScanRef.current(code);
          }
        }, 250);
      } catch {
        setError("Couldn't open the camera. Allow camera access in the browser, or use a scanner or type the code.");
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open]);

  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Camera scanner" className="m-auto w-[min(92vw,28rem)] rounded-2xl bg-background p-4 text-foreground backdrop:bg-scrim">
      <video ref={video} muted playsInline className="aspect-[4/3] w-full rounded-lg bg-chrome object-cover" />
      <p className="mt-3 text-sm text-muted" role={error ? "alert" : "status"}>{error || "Point the camera at a barcode. Each item is added as it's read."}</p>
      <Button type="button" size="lg" className="mt-3 w-full" onClick={onClose}>Done</Button>
    </dialog>
  );
}
