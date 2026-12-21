"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { formatTotal } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Hand-drawn charts: no dependency, real text sizes, work offline.
 * Interaction is hover, tap and keyboard focus alike, and every value is also readable as text.
 */

// Maple stays reserved for problems, so charts use the calmer brand colours.
export const TONES = [
  { bg: "bg-ink", stroke: "stroke-ink" },
  { bg: "bg-terracotta", stroke: "stroke-terracotta" },
  { bg: "bg-sage", stroke: "stroke-sage" },
  { bg: "bg-success", stroke: "stroke-success" },
];

const fmtDay = (ts: number) => new Intl.DateTimeFormat("en-CA", { weekday: "short", month: "short", day: "numeric" }).format(ts);

/** Pairs of bars per day. Point at a day for its numbers; the legend switches a series on or off. */
export function Columns({ data, aLabel, bLabel, fmt = String }: { data: { day: number; a: number; b: number }[]; aLabel: string; bLabel: string; fmt?: (n: number) => string }) {
  const [active, setActive] = useState<number | null>(null);
  const [off, setOff] = useState({ a: false, b: false });
  const shown = data.map((d) => ({ ...d, a: off.a ? 0 : d.a, b: off.b ? 0 : d.b }));
  const top = Math.ceil(Math.max(4, ...shown.flatMap((d) => [d.a, d.b])) / 4) * 4;
  const sum = (k: "a" | "b") => data.reduce((n, d) => n + d[k], 0);
  const day = active === null ? null : data[active];

  return (
    <figure onMouseLeave={() => setActive(null)}>
      <p aria-live="polite" className="mb-3 min-h-6 text-sm">
        {day ? (
          <><b>{fmtDay(day.day)}</b> · {aLabel} <b className="tabular-nums">{fmt(day.a)}</b> · {bLabel} <b className="tabular-nums">{fmt(day.b)}</b></>
        ) : (
          <span className="text-muted">Point at a day for its numbers.</span>
        )}
      </p>
      <div className="relative ml-14">
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${f * 100}%` }}>
            <span className="absolute -top-2.5 -left-14 w-12 text-right text-xs tabular-nums text-muted">{fmt(top * f)}</span>
          </div>
        ))}
        <div role="group" aria-label={`${aLabel} and ${bLabel} per day`} className="relative flex h-44 items-end gap-[3px]">
          {shown.map((d, i) => (
            <button
              key={d.day} type="button" aria-label={`${fmtDay(d.day)}: ${fmt(data[i].a)} ${aLabel.toLowerCase()}, ${fmt(data[i].b)} ${bLabel.toLowerCase()}`}
              onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(active === i ? null : i)}
              className={cn("flex h-full min-w-0 flex-1 cursor-pointer items-end justify-center gap-px rounded-sm transition-colors", active === i && "bg-ink/10")}
            >
              <span className="w-1/2 max-w-3 rounded-t-sm bg-sage transition-[height]" style={{ height: `${(d.a / top) * 100}%` }} />
              <span className="w-1/2 max-w-3 rounded-t-sm bg-coral transition-[height]" style={{ height: `${(d.b / top) * 100}%` }} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-1.5 ml-14 flex justify-between text-xs text-muted"><span>{new Intl.DateTimeFormat("en-CA", { month: "short", day: "numeric" }).format(data[0].day)}</span><span>Today</span></div>
      <figcaption className="mt-3 flex flex-wrap gap-2 text-sm">
        {([["a", aLabel, "bg-sage"], ["b", bLabel, "bg-coral"]] as const).map(([k, label, bg]) => (
          <button key={k} type="button" aria-pressed={!off[k]} onClick={() => setOff({ ...off, [k]: !off[k] })}
            className={cn("flex min-h-9 items-center gap-2 rounded-full border border-border px-3", off[k] ? "text-muted line-through" : "bg-surface")}>
            <i className={cn("size-3 rounded-sm", bg, off[k] && "opacity-30")} />{label} <b className="tabular-nums">{fmt(sum(k))}</b>
          </button>
        ))}
      </figcaption>
    </figure>
  );
}

/** Share of value by group. Point at a slice or a legend row to highlight it and read its value in the centre. */
export function Donut({ parts }: { parts: { name: string; value: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const total = parts.reduce((n, p) => n + p.value, 0);
  // Top 3 get their own colour, the rest share "Other".
  const shown = parts.length > 4 ? [...parts.slice(0, 3), { name: "Other", value: parts.slice(3).reduce((n, p) => n + p.value, 0) }] : parts;
  const starts = shown.map((_, i) => shown.slice(0, i).reduce((n, p) => n + (p.value / total) * 100, 0));
  const a = active === null ? null : shown[active];

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row" onMouseLeave={() => setActive(null)}>
      <div className="relative size-36 shrink-0">
        <svg viewBox="0 0 36 36" aria-hidden className="size-full -rotate-90">
          <circle cx="18" cy="18" r="15.9155" fill="none" strokeWidth="5" className="stroke-sand" />
          {shown.map((p, i) => {
            const pct = (p.value / total) * 100;
            return (
              <circle key={p.name} cx="18" cy="18" r="15.9155" fill="none" pathLength="100" strokeDasharray={`${pct} ${100 - pct}`} strokeDashoffset={-starts[i]}
                strokeWidth={active === i ? 6.5 : 5} opacity={active === null || active === i ? 1 : 0.3}
                onMouseEnter={() => setActive(i)} onClick={() => setActive(active === i ? null : i)}
                className={cn(TONES[i].stroke, "cursor-pointer transition-all")} />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center p-6 text-center leading-tight">
          <span className="text-lg font-extrabold tabular-nums">{a ? `${Math.round((a.value / total) * 100)}%` : formatTotal(total)}</span>
          <span className="truncate text-xs text-muted">{a ? a.name : "total"}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1">
        {shown.map((p, i) => (
          <li key={p.name}>
            <button type="button" aria-pressed={active === i} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(active === i ? null : i)}
              className={cn("flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm transition-colors", active === i ? "bg-sand" : "hover:bg-sand/60")}>
              <i className={`size-3 shrink-0 rounded-sm ${TONES[i].bg}`} />
              <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
              <span className="tabular-nums text-muted">{Math.round((p.value / total) * 100)}%</span>
              <span className="w-20 text-right font-semibold tabular-nums">{formatTotal(p.value)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface BarItem { key: string; label: string; sub?: string; value: number; text: string; lead?: ReactNode; href?: string; onClick?: () => void; hint?: string }

/** Horizontal bars. A row with `href` or `onClick` is a real link or button. */
export function BarList({ items }: { items: BarItem[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="-mx-2 space-y-1">
      {items.map((i) => {
        const cls = "group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left";
        const body = (
          <>
            {i.lead}
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-medium">{i.label}{i.sub && <span className="ml-2 font-normal text-muted">{i.sub}</span>}</span>
                <span className="shrink-0 font-semibold tabular-nums">{i.text}</span>
              </span>
              <span className="mt-1.5 block h-2 rounded-full bg-sand"><span className="block h-full rounded-full bg-ink transition-[width] group-hover:bg-terracotta group-focus-visible:bg-terracotta" style={{ width: `${(i.value / max) * 100}%` }} /></span>
            </span>
          </>
        );
        return (
          <li key={i.key}>
            {i.href ? <Link href={i.href} title={i.hint} className={cn(cls, "hover:bg-sand/60")}>{body}</Link>
              : i.onClick ? <button type="button" title={i.hint} onClick={i.onClick} className={cn(cls, "hover:bg-sand/60")}>{body}</button>
              : <div className={cls}>{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}
