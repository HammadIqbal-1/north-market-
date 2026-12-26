import type { ComponentType } from "react";
import { FormSkeleton, HeroSkeleton, ListSkeleton, MovementRowsSkeleton, PillsSkeleton, SearchSkeleton, Skeleton, TilesSkeleton, TransferRowsSkeleton, UserRowsSkeleton, WarehouseCardsSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// One placeholder per screen, built from that screen's real frame: same widths, hero, toolbar and row shapes.
// Used by each route's loading.tsx (while its code downloads), by the pages themselves (while data loads) and by AppShell (reload).

const Frame = ({ wide = "max-w-6xl", children }: { wide?: string; children: React.ReactNode }) => <div className={cn("mx-auto", wide)}>{children}</div>;

export const DashboardSkeleton = () => (
  <div role="status" aria-label="Loading" className="mx-auto max-w-6xl">
    <div className="flex flex-wrap items-center justify-between gap-3"><Skeleton className="h-8 w-44" /><Skeleton className="h-11 w-60 rounded-full" /></div>
    <div className="mt-5 space-y-5">
      <div className="space-y-2"><Skeleton className="h-7 w-64" /><Skeleton className="h-5 w-80 max-w-full" /></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-3xl" />)}</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}</div>
      <div className="grid gap-5 lg:grid-cols-12">
        <Skeleton className="h-80 rounded-3xl lg:col-span-7" />
        <div className="grid gap-5 lg:col-span-5"><Skeleton className="h-48 rounded-3xl" /><Skeleton className="h-48 rounded-3xl" /></div>
      </div>
    </div>
    <div className="mt-5 grid gap-5 lg:grid-cols-12">
      <Skeleton className="h-80 rounded-[2rem] lg:col-span-8" />
      <Skeleton className="h-80 rounded-3xl lg:col-span-4" />
      <Skeleton className="h-72 rounded-3xl lg:col-span-7" />
      <Skeleton className="h-72 rounded-3xl lg:col-span-5" />
      <Skeleton className="h-72 rounded-3xl lg:col-span-5" />
      <Skeleton className="h-72 rounded-3xl lg:col-span-7" />
    </div>
  </div>
);

export const ProductsSkeleton = () => (
  <Frame><HeroSkeleton title="Products" actions={2} stats={["Products", "Categories", "Low stock here", "Sold out here"]} /><SearchSkeleton className="mt-5" /><ListSkeleton /></Frame>
);

export const InventorySkeleton = () => (
  <Frame>
    <HeroSkeleton title="Inventory" stats={["Products", "Units on hand", "Low", "Out"]} />
    <PillsSkeleton n={2} className="mt-5" />
    <div className="mt-5 flex flex-col gap-3 md:flex-row"><SearchSkeleton className="flex-1" /><div className="grid grid-cols-2 gap-3 md:flex"><Skeleton className="h-12 md:w-44" /><Skeleton className="h-12 md:w-48" /></div></div>
    <PillsSkeleton n={3} className="mt-3" />
    <ListSkeleton />
  </Frame>
);

export const MovementsSkeleton = () => (
  <Frame>
    <HeroSkeleton title="Inventory" stats={["Changes shown", "Units in", "Units out"]} />
    <PillsSkeleton n={2} className="mt-5" />
    <div className="mt-5 flex flex-col gap-3 md:flex-row"><SearchSkeleton className="flex-1" /><Skeleton className="h-12 md:w-52" /></div>
    <MovementRowsSkeleton />
  </Frame>
);

export const TransfersSkeleton = () => (
  <Frame><HeroSkeleton title="Transfers" actions={1} stats={["Waiting to receive", "Incoming", "Outgoing", "All transfers"]} /><PillsSkeleton className="mt-5" /><TransferRowsSkeleton /></Frame>
);

export const NewTransferSkeleton = () => (
  <Frame><HeroSkeleton title="New transfer" /><div className="mt-5 grid gap-3 md:grid-cols-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div><SearchSkeleton className="mt-4" /><ListSkeleton rows={4} /></Frame>
);

export const TransferDetailSkeleton = () => (
  <Frame><HeroSkeleton stats={["Units", "Products", "Status"]} /><ListSkeleton rows={4} /></Frame>
);

/** Sales and Purchases share one screen: scan box and bill lines on the left, total and recent bills on the right. */
export const BillSkeleton = ({ title }: { title: string }) => (
  <Frame>
    <HeroSkeleton title={title} stats={["Today", "Bills today", "Units today"]} />
    <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div><Skeleton className="h-14 w-full" /><Skeleton className="mt-6 h-32 w-full border border-dashed border-border bg-transparent" /></div>
      <aside className="space-y-4">
        <div className="card space-y-3 p-4"><div className="flex items-baseline justify-between"><Skeleton className="h-4 w-16" /><Skeleton className="h-8 w-28" /></div><Skeleton className="h-14 w-full rounded-full" /></div>
        <section className="card space-y-3 p-4"><Skeleton className="h-6 w-32" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></section>
      </aside>
    </div>
  </Frame>
);
export const SalesSkeleton = () => <BillSkeleton title="Sales" />;
export const PurchasesSkeleton = () => <BillSkeleton title="Purchases" />;

export const ReturnsSkeleton = () => (
  <Frame><HeroSkeleton title="Returns" subtitle="Scan the customer's receipt to put returned items back in stock." stats={["Returns today", "Refunded today", "Pieces restocked today"]} />
    <div className="mt-5"><Skeleton className="h-14 w-full" /><div className="mt-8 card space-y-3 p-4 md:p-6"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div></div></Frame>
);

export const ReportsSkeleton = () => (
  <Frame>
    <HeroSkeleton title="Reports" subtitle="Figures come from this device and update as you work." actions={1} />
    <div className="mt-5 flex gap-2 overflow-hidden">{[0, 1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-11 w-28 shrink-0 rounded-xl" />)}</div>
    <div className="mt-4 flex gap-2 overflow-hidden">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-9 w-24 shrink-0 rounded-full" />)}</div>
    <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-32 rounded-3xl" />)}</div>
    <Skeleton className="mt-4 h-72 rounded-3xl" />
  </Frame>
);

export const UsersSkeleton = () => (
  <Frame><HeroSkeleton title="Users" subtitle="Who can sign in, and which warehouse each person works in." actions={1} stats={["People", "Owners", "Warehouse staff"]} /><Skeleton className="mt-4 h-16 w-full" /><UserRowsSkeleton /></Frame>
);

export const WarehousesSkeleton = () => (
  <Frame><HeroSkeleton title="Warehouses" subtitle="Where your stock lives. Stock is counted per warehouse." actions={1} stats={["Active warehouses", "Units held", "Stock value", "Open transfers"]} /><WarehouseCardsSkeleton /></Frame>
);

/** Settings as grey blocks at the real screen's measured sizes: hero, the section menu, and one block per section. */
export const SettingsSkeleton = () => (
  <div role="status" aria-label="Loading" className="mx-auto max-w-6xl">
    <Skeleton className="h-64 rounded-[2rem] md:h-[225px]" />
    <div className="mt-8 grid gap-8 md:grid-cols-[13rem_1fr]">
      <div className="-mx-4 flex gap-1 overflow-hidden px-4 md:mx-0 md:flex-col md:px-0">{[0, 1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-11 w-32 shrink-0 rounded-xl md:w-full" />)}</div>
      <div className="space-y-10 pb-6">
        {[258, 526, 128, 128, 138, 358, 310].map((h) => <Skeleton key={h} style={{ height: h }} className="rounded-3xl" />)}
      </div>
    </div>
  </div>
);

export const MoreSkeleton = () => (
  <Frame wide="max-w-xl">
    <HeroSkeleton title="More" />
    <Skeleton className="mt-4 h-20 w-full rounded-3xl" />
    {[0, 1].map((g) => <section key={g} className="mt-6"><Skeleton className="mb-2 h-4 w-24" /><div className="divide-y divide-border overflow-hidden card">{[0, 1, 2].map((i) => <div key={i} className="flex min-h-14 items-center gap-3 px-4"><Skeleton className="size-5" /><Skeleton className="h-4 w-32" /></div>)}</div></section>)}
  </Frame>
);

export const NewProductSkeleton = () => <Frame><HeroSkeleton title="New product" /><FormSkeleton fields={8} /></Frame>;

export const ProductDetailSkeleton = () => (
  <Frame wide="max-w-4xl">
    <HeroSkeleton stats={["x"]} />
    <TilesSkeleton />
    <section className="mt-6"><Skeleton className="mb-3 h-6 w-44" /><ListSkeleton rows={2} /></section>
    <section className="mt-6"><Skeleton className="mb-3 h-6 w-24" /><FormSkeleton fields={6} /></section>
  </Frame>
);

export const ImportSkeleton = () => <Frame><HeroSkeleton title="Import products" /><Skeleton className="mt-5 h-48 w-full border border-dashed border-border bg-transparent" /></Frame>;

/** Which placeholder fits a URL path. AppShell uses it on reload, before the page itself is allowed to render. */
const ROUTES: [RegExp, ComponentType][] = [
  [/^\/dashboard/, DashboardSkeleton], [/^\/products\/new/, NewProductSkeleton], [/^\/products\/import/, ImportSkeleton], [/^\/products\/[^/]+/, ProductDetailSkeleton], [/^\/products/, ProductsSkeleton],
  [/^\/inventory\/movements/, MovementsSkeleton], [/^\/inventory/, InventorySkeleton],
  [/^\/transfers\/new/, NewTransferSkeleton], [/^\/transfers\/[^/]+/, TransferDetailSkeleton], [/^\/transfers/, TransfersSkeleton],
  [/^\/sales/, SalesSkeleton], [/^\/purchases/, PurchasesSkeleton], [/^\/returns/, ReturnsSkeleton], [/^\/notifications/, ReturnsSkeleton], [/^\/reports/, ReportsSkeleton],
  [/^\/users/, UsersSkeleton], [/^\/warehouses/, WarehousesSkeleton], [/^\/settings/, SettingsSkeleton], [/^\/more/, MoreSkeleton],
];
export function RouteSkeleton({ path }: { path: string }) {
  const Fit = ROUTES.find(([re]) => re.test(path))?.[1] ?? ProductsSkeleton;
  return <Fit />;
}

