# North Smart Houses — Inventory

Offline-first inventory PWA for two warehouses (Next.js App Router, TypeScript, Tailwind v4, Dexie, Serwist, TanStack Query, Zod).

```bash
pnpm install
pnpm dev                 # service worker is disabled in dev
pnpm build && pnpm start # test PWA / offline behaviour here
pnpm typecheck && pnpm lint && pnpm test
```

- Specs: [`docs/`](docs) (requirements, frontend, backend, brand sheet)
- Project conventions & goal: [`CLAUDE.md`](CLAUDE.md)
- Layout: `src/app` routes · `src/db` Dexie + repositories · `src/features` domain logic · `src/components` UI · `src/lib` shared
