import { cn } from "@/lib/utils";

/** A small set of mutually exclusive choices, shown as one pill. */
export function Segmented<T extends string>({ value, onChange, options, label, className }: {
  value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex gap-1 rounded-lg bg-sand p-1", className)}>
      {options.map(([k, text]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={cn("h-10 rounded-md px-4 text-sm font-semibold whitespace-nowrap", value === k ? "bg-ink text-sand" : "text-ink/70")}>{text}</button>
      ))}
    </div>
  );
}
