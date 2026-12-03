import type { ReactNode } from "react";
import { formatTotal } from "@/lib/format";

/** Hand-drawn charts: no dependency, real text sizes, work offline. Every chart also states its numbers in text. */

// Maple stays reserved for problems, so charts use the calmer brand colours.
export const TONES = [
  { bg: "bg-ink", stroke: "stroke-ink" },
  { bg: "bg-terracotta", stroke: "stroke-terracotta" },
  { bg: "bg-sage", stroke: "stroke-sage" },
  { bg: "bg-success", stroke: "stroke-success" },
];

/** Pairs of bars per day (e.g. stock in vs out). */
export function Columns({ data, aLabel, bLabel }: { data: { day: number; a: number; b: number }[]; aLabel: string; bLabel: string }) {
  const max = Math.max(4, ...data.flatMap((d) => [d.a, d.b]));
  const top = Math.ceil(max / 4) * 4;
  const fmt = (ts: number) => new Intl.DateTimeFormat("en-CA", { month: "short", day: "numeric" }).format(ts);
  const sumA = data.reduce((n, d) => n + d.a, 0);
  const sumB = data.reduce((n, d) => n + d.b, 0);
  return (
    <figure>
      <div className="relative ml-8">
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${f * 100}%` }}>
            <span className="absolute -top-2.5 -left-8 w-6 text-right text-xs tabular-nums text-muted">{top * f}</span>
          </div>
        ))}
        <div role="img" aria-label={`${aLabel}: ${sumA} units. ${bLabel}: ${sumB} units. Last ${data.length} days.`} className="relative flex h-44 items-end gap-[3px]">
          {data.map((d) => (
            <div key={d.day} title={`${fmt(d.day)}: ${d.a} ${aLabel.toLowerCase()}, ${d.b} ${bLabel.toLowerCase()}`} className="flex h-full min-w-0 flex-1 items-end justify-center gap-px">
              <span className="w-1/2 max-w-3 rounded-t-sm bg-sage" style={{ height: `${(d.a / top) * 100}%` }} />
              <span className="w-1/2 max-w-3 rounded-t-sm bg-ink" style={{ height: `${(d.b / top) * 100}%` }} />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1.5 ml-8 flex justify-between text-xs text-muted"><span>{fmt(data[0].day)}</span><span>Today</span></div>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="flex items-center gap-2"><i className="size-3 rounded-sm bg-sage" />{aLabel} <b className="tabular-nums">{sumA}</b></span>
        <span className="flex items-center gap-2"><i className="size-3 rounded-sm bg-ink" />{bLabel} <b className="tabular-nums">{sumB}</b></span>
      </figcaption>
    </figure>
  );
}

/** Share of value by group. The legend carries the figures; the ring is the glance. */
export function Donut({ parts }: { parts: { name: string; value: number }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  // Top 3 get their own colour, the rest share "Other".
  const shown = parts.length > 4 ? [...parts.slice(0, 3), { name: "Other", value: parts.slice(3).reduce((n, p) => n + p.value, 0) }] : parts;
  const starts = shown.map((_, i) => shown.slice(0, i).reduce((n, p) => n + (p.value / total) * 100, 0));
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <svg viewBox="0 0 36 36" aria-hidden className="size-36 shrink-0 -rotate-90">
        <circle cx="18" cy="18" r="15.9155" fill="none" strokeWidth="5" className="stroke-sand" />
        {shown.map((p, i) => {
          const pct = (p.value / total) * 100;
          return <circle key={p.name} cx="18" cy="18" r="15.9155" fill="none" strokeWidth="5" pathLength="100" strokeDasharray={`${pct} ${100 - pct}`} strokeDashoffset={-starts[i]} className={TONES[i].stroke} />;
        })}
      </svg>
      <ul className="w-full min-w-0 flex-1 space-y-2.5">
        {shown.map((p, i) => (
          <li key={p.name} className="flex items-center gap-2.5 text-sm">
            <i className={`size-3 shrink-0 rounded-sm ${TONES[i].bg}`} />
            <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
            <span className="tabular-nums text-muted">{Math.round((p.value / total) * 100)}%</span>
            <span className="w-20 text-right font-semibold tabular-nums">{formatTotal(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal bars with a label and value; optional leading image. */
export function BarList({ items }: { items: { key: string; label: string; sub?: string; value: number; text: string; lead?: ReactNode }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-4">
      {items.map((i) => (
        <li key={i.key} className="flex items-center gap-3">
          {i.lead}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium">{i.label}{i.sub && <span className="ml-2 text-muted">{i.sub}</span>}</span>
              <span className="shrink-0 font-semibold tabular-nums">{i.text}</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-sand"><div className="h-full rounded-full bg-ink" style={{ width: `${(i.value / max) * 100}%` }} /></div>
          </div>
        </li>
      ))}
    </ul>
  );
}
