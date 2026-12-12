import type { ReactNode } from "react";

/** The dark band every screen opens with: title, one line of context, actions, and optionally the key numbers. */
export function PageHero({ title, subtitle, back, lead, actions, stats, children }: {
  title: ReactNode; subtitle?: ReactNode; back?: ReactNode; lead?: ReactNode; actions?: ReactNode;
  stats?: [string, string | undefined][]; children?: ReactNode;
}) {
  return (
    <header className="dash-hero p-5 md:p-8">
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {lead}
          <div className="min-w-0">
            {back}
            <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">{title}</h1>
            {subtitle && <p className="mt-1 opacity-80">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children && <div className="relative mt-4">{children}</div>}
      {stats && (
        <dl className="relative mt-6 flex flex-wrap gap-x-10 gap-y-3 border-t border-chrome-foreground/20 pt-5">
          {stats.map(([label, value]) => (
            <div key={label}><dt className="text-sm opacity-70">{label}</dt><dd className="text-2xl font-extrabold tabular-nums md:text-3xl">{value ?? "–"}</dd></div>
          ))}
        </dl>
      )}
    </header>
  );
}
