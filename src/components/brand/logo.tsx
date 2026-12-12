import { cn } from "@/lib/utils";

/** The North Stock mark: an N that points north, with a guiding star, on an aurora-mint tile. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden className={cn("size-9", className)}>
      <rect width="120" height="120" rx="28" fill="var(--coral)" />
      <path d="M34 90V34L86 90V34" fill="none" stroke="var(--on-coral)" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M92 14l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="var(--on-coral)" />
    </svg>
  );
}

/** Mark plus wordmark. The text takes the surrounding colour, so it works on the dark sidebar and in both themes. */
export function Logo({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={size === "lg" ? "size-12" : "size-9"} />
      <span aria-label="The North Stock" className={cn("font-extrabold tracking-tight lowercase", size === "lg" ? "text-3xl" : "text-xl")}>the<span className="text-coral">north</span>stock</span>
    </span>
  );
}
