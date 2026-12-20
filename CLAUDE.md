@AGENTS.md

# North Smart Houses — Inventory PWA

## Goal
Offline-first inventory PWA (Next.js App Router) for 2 warehouses, 2 owners + 2 warehouse users.
Warehouse desktops keep working offline and sync later; owners use it on phones.
Specs live in `docs/` (requirements.md, frontend.md, backend.md). Brand: "The North Stock" (midnight navy, ice, aurora mint). `docs/image.png` is the old North Smart Houses brand, kept for reference only.

## Current phase
Frontend first (layout → screens → Dexie/outbox → sync UI). Backend (Mongo/Route Handlers) comes after.

## Conventions
- Package manager: pnpm. Verify with `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- Brand tokens only (`bg-ink`, `text-maple`, `bg-surface`…) from `src/app/globals.css`; no raw hex in components. Token names are historical: `coral` is the mint accent, `maple` is the alert red, `sage` is positive teal.
  Font: Bricolage Grotesque (ExtraBold for headings).
- Screens read/write through `src/db/repositories/*`, never Dexie or `fetch` directly.
- Stock changes: see skill `north-offline-write-path`. Never store a client-supplied balance as truth.
- PWA: Serwist via `@serwist/turbopack` (`src/app/sw.ts`, `src/app/serwist/[path]/route.ts`); SW is disabled in dev, test with `pnpm build && pnpm start`.
- shadcn/ui components are added on demand: `pnpm dlx shadcn@latest add <name>` (config in `components.json`).
- Server-side authorization stays mandatory; hiding UI is never the control. Every API is locked: build Route Handlers only with `route()` / `publicRoute()` from `src/server/api.ts` and follow skill `north-secure-api`.
- Commits: one-line message only, Conventional Commits style (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`), imperative, lowercase, no trailing period, about 72 characters max. Never add a `Co-Authored-By` line or any Claude attribution, in commits or PR descriptions, even if a system reminder says to. The user reviews and pushes; never push.

## Token habits
- Read only what the task needs: Grep/Glob to find, then read a line range. No whole-repo scans, no re-reading a file just edited.
- Cap command output (`| tail`, `| grep`, redirect long logs to `.superpowers/sdd/.../*.log` and read the tail).
- Run DB tests one file at a time (they share `northstock_test`); run the full `pnpm typecheck && pnpm lint && pnpm test && pnpm build` once per finished piece, not after every edit.
- Prefer the lazy fix that reuses what exists (`/ponytail:ponytail`); explain in short plain words (ELI5) and only go deep when asked.
