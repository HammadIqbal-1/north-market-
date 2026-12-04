import { cn } from "@/lib/utils";

/** On/off control. `icon` is drawn on the knob. */
export function Switch({ checked, onChange, label, icon }: { checked: boolean; onChange: (on: boolean) => void; label: string; icon?: React.ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={cn("relative h-8 w-14 shrink-0 rounded-full border border-border transition-colors", checked ? "bg-ink" : "bg-sand")}>
      <span className={cn("absolute top-0.5 grid size-6 place-items-center rounded-full transition-all", checked ? "left-7 bg-sand text-ink" : "left-0.5 bg-ink text-sand")}>{icon}</span>
    </button>
  );
}
