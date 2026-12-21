import type { ReactNode } from "react";
import { PageHero } from "@/components/ui/page-hero";
import { cn } from "@/lib/utils";

/** A pulsing block. Size it like the thing it stands in for, so nothing jumps when the real content arrives. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-lg bg-border motion-reduce:animate-none", className)} />;
}

// On the dark hero band a grey block would glare, so bars there use the hero's own text colour.
const onHero = "bg-chrome-foreground/20";
const times = (n: number) => Array.from({ length: n }, (_, i) => i);

/** The real hero band: real title, real subtitle and stat labels (they are fixed text); only the numbers and buttons are bars. */
export function HeroSkeleton({ title, subtitle, stats = [], actions = 0, lead }: { title?: ReactNode; subtitle?: ReactNode; stats?: string[]; actions?: number; lead?: ReactNode }) {
  return (
    <PageHero lead={lead} title={title ?? <Skeleton className={cn("h-9 w-48", onHero)} />} subtitle={subtitle}
      actions={actions > 0 ? times(actions).map((i) => <Skeleton key={i} className={cn("h-11 w-32 rounded-full", onHero)} />) : undefined}
      stats={stats.map((s) => [s, <Skeleton key={s} className={cn("mt-1 h-7 w-14", onHero)} />] as [ReactNode, ReactNode])} />
  );
}

export const SearchSkeleton = ({ className }: { className?: string }) => <Skeleton className={cn("h-12 w-full rounded-lg", className)} />;

/** Segmented control / filter pills: the sand rail with a few buttons. */
export function PillsSkeleton({ n = 3, className }: { n?: number; className?: string }) {
  return <div aria-hidden className={cn("inline-flex gap-1 rounded-lg bg-sand p-1", className)}>{times(n).map((i) => <Skeleton key={i} className="h-10 w-20 rounded-md bg-surface" />)}</div>;
}

/** Number tiles (label + big figure), as on reports and product detail. */
export function TilesSkeleton({ n = 4, className = "md:grid-cols-4" }: { n?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("mt-4 grid grid-cols-2 gap-3", className)}>
      {times(n).map((i) => <div key={i} className="card space-y-2 p-4"><Skeleton className="h-3.5 w-20" /><Skeleton className="h-7 w-24" /></div>)}
    </div>
  );
}

/** Product / stock rows: card, thumb, two lines, a figure. */
export function ListSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <ul role="status" aria-label="Loading" className="mt-5 divide-y divide-border overflow-hidden card">
      {times(rows).map((i) => (
        <li key={i} className="flex items-center gap-3 p-3">
          <Skeleton className="size-11 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-1/4" /></div>
          <Skeleton className="h-4 w-12" />
        </li>
      ))}
    </ul>
  );
}

/** Stock movement rows: two text lines left, a signed quantity right. */
export function MovementRowsSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <ul role="status" aria-label="Loading" className="mt-5 divide-y divide-border overflow-hidden card">
      {times(rows).map((i) => (
        <li key={i} className="flex items-center justify-between gap-3 p-4">
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-1/3" /></div>
          <Skeleton className="h-6 w-14" />
        </li>
      ))}
    </ul>
  );
}

/** Transfer rows: number, route, counts on the left; status badge on the right. */
export function TransferRowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <ul role="status" aria-label="Loading" className="mt-4 divide-y divide-border overflow-hidden card">
      {times(rows).map((i) => (
        <li key={i} className="flex min-h-20 items-center justify-between gap-3 p-4">
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-28" /><Skeleton className="h-3.5 w-1/2" /><Skeleton className="h-3 w-2/5" /></div>
          <Skeleton className="h-7 w-24 rounded-full" />
        </li>
      ))}
    </ul>
  );
}

/** User rows: round initials, name + role chip, details, and the Edit / Delete buttons. */
export function UserRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <ul role="status" aria-label="Loading" className="mt-5 divide-y divide-border overflow-hidden card">
      {times(rows).map((i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 basis-56 space-y-2"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-3.5 w-3/5" /><Skeleton className="h-3 w-2/5" /></div>
          <div className="flex gap-2"><Skeleton className="h-9 w-20" /><Skeleton className="h-9 w-20" /></div>
        </li>
      ))}
    </ul>
  );
}

/** Warehouse cards: two across, icon + name + status, four figures, three buttons. */
export function WarehouseCardsSkeleton({ n = 2 }: { n?: number }) {
  return (
    <ul role="status" aria-label="Loading" className="mt-6 grid gap-4 md:grid-cols-2">
      {times(n).map((i) => (
        <li key={i} className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3"><Skeleton className="size-11 rounded-lg" /><div className="space-y-2"><Skeleton className="h-5 w-32" /><Skeleton className="h-3.5 w-20" /></div></div>
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{times(4).map((k) => <div key={k} className="space-y-2"><Skeleton className="h-3.5 w-12" /><Skeleton className="h-6 w-16" /></div>)}</div>
          <div className="mt-4 flex gap-2"><Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-24" /></div>
        </li>
      ))}
    </ul>
  );
}

/** A table card with a header row, as on the reports tabs. */
export function TableSkeleton({ cols = 4, rows = 6 }: { cols?: number; rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="mt-4 overflow-hidden card">
      <div className="flex gap-4 border-b border-border p-3">{times(cols).map((i) => <Skeleton key={i} className={cn("h-4 flex-1", i === 0 && "flex-[2]")} />)}</div>
      <div className="divide-y divide-border">
        {times(rows).map((r) => <div key={r} className="flex items-center gap-4 p-3">{times(cols).map((i) => <Skeleton key={i} className={cn("h-4 flex-1", i === 0 && "flex-[2]")} />)}</div>)}
      </div>
    </div>
  );
}

/** Label + input pairs, for form screens. */
export function FormSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <div role="status" aria-label="Loading" className="mt-5 grid gap-4 card p-5 md:grid-cols-2">
      {times(fields).map((i) => <div key={i} className="space-y-2"><Skeleton className="h-3.5 w-24" /><Skeleton className="h-12 w-full" /></div>)}
    </div>
  );
}

/** A titled settings-style card of rows (label + control). */
export function SectionSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <section aria-hidden className="mt-6">
      <Skeleton className="h-6 w-40" />
      <div className="mt-3 divide-y divide-border overflow-hidden card">
        {times(rows).map((i) => (
          <div key={i} className="flex min-h-16 items-center justify-between gap-4 px-4 py-3">
            <div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-3 w-1/2" /></div>
            <Skeleton className="h-8 w-14 rounded-full" />
          </div>
        ))}
      </div>
    </section>
  );
}
