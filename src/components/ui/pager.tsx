"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

export const PAGE_SIZE = 10;

/** Slices a loaded list into pages. Pass `resetKey` (e.g. the search text) to jump back to page 1 when it changes. */
export function usePaged<T>(rows: T[] | undefined, resetKey = "", size = PAGE_SIZE) {
  const [state, setState] = useState({ page: 0, key: resetKey });
  const pages = Math.max(1, Math.ceil((rows?.length ?? 0) / size));
  const page = state.key !== resetKey ? 0 : Math.min(state.page, pages - 1);
  return {
    items: rows?.slice(page * size, (page + 1) * size),
    pager: { page, pages, total: rows?.length ?? 0, size, onPage: (p: number) => setState({ page: p, key: resetKey }) },
  };
}

export interface PagerProps { page: number; pages: number; total: number; size: number; onPage: (page: number) => void }

/** Hides itself when everything fits on one page. */
export function Pager({ page, pages, total, size, onPage }: PagerProps) {
  if (pages <= 1) return null;
  const btn = "inline-flex h-10 items-center gap-1 rounded-md px-3 text-sm font-semibold disabled:opacity-40 enabled:hover:bg-sand/70";
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3">
      <p className="text-sm text-muted tabular-nums">{page * size + 1}–{Math.min((page + 1) * size, total)} of {total}</p>
      <div className="flex items-center gap-1">
        <button type="button" className={btn} disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden className="size-4" />Prev</button>
        <span className="px-2 text-sm tabular-nums">Page {page + 1} of {pages}</span>
        <button type="button" className={btn} disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next<ChevronRight aria-hidden className="size-4" /></button>
      </div>
    </nav>
  );
}
