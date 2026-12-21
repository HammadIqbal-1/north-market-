"use client";

import dynamic from "next/dynamic";

const Scanner = dynamic(() => import("./camera-scanner").then((m) => m.CameraScanner), { ssr: false });

/** The camera + barcode decoder is big, so it downloads only the first time someone opens the scanner. */
export function CameraScanner(props: { open: boolean; onClose: () => void; onScan: (code: string) => void }) {
  return props.open ? <Scanner {...props} /> : null;
}
