import { Minus, Plus } from "lucide-react";
import { Button } from "./button";

/** − [n] +. Stepping below 1 reports 0 so the caller can remove the line. Typing replaces the value (selected on focus). */
export function QtyStepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center">
      <Button type="button" variant="secondary" aria-label={`Remove one ${label}`} onClick={() => onChange(value - 1)} className="size-11 px-0"><Minus aria-hidden className="size-4" /></Button>
      <input
        aria-label={`Quantity of ${label}`} inputMode="numeric" value={value} onFocus={(e) => e.target.select()}
        onChange={(e) => { const n = parseInt(e.target.value, 10); if (n > 0) onChange(n); }}
        className="h-11 w-14 bg-transparent text-center text-lg font-extrabold tabular-nums"
      />
      <Button type="button" variant="secondary" aria-label={`Add one ${label}`} onClick={() => onChange(value + 1)} className="size-11 px-0"><Plus aria-hidden className="size-4" /></Button>
    </div>
  );
}
