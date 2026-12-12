"use client";

import { Camera, ScanBarcode } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/**
 * USB/Bluetooth scanners type the code and press Enter, so a focused input is all they need.
 * Typing a barcode or SKU by hand works the same way.
 */
export function ScanInput({ onScan, onCamera, label = "Scan or type a barcode or SKU", submitLabel = "Add" }: { onScan: (code: string) => void; onCamera?: () => void; label?: string; submitLabel?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) return;
        onScan(value.trim());
        setValue("");
        ref.current?.focus(); // ready for the next item
      }}
      className="flex gap-2"
    >
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">{label}</span>
        <ScanBarcode aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
        <input
          ref={ref} value={value} onChange={(e) => setValue(e.target.value)} autoFocus autoComplete="off" inputMode="text" enterKeyHint="go"
          placeholder={label} className={cn(inputClass, "mt-0 pl-11")}
        />
      </label>
      <Button type="submit" size="lg">{submitLabel}</Button>
      {onCamera && (
        <Button type="button" variant="secondary" size="lg" onClick={onCamera} aria-label="Scan with camera">
          <Camera aria-hidden className="size-5" />
        </Button>
      )}
    </form>
  );
}
