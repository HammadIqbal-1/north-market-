import type { Product } from "@/types/inventory";
import { cn } from "@/lib/utils";

// One object URL per product version, so live re-renders don't flicker or leak.
const urls = new Map<string, { at: number; url: string }>();
function urlFor(p: Pick<Product, "id" | "image" | "updatedAt">) {
  if (!p.image) return;
  const hit = urls.get(p.id);
  if (hit?.at === p.updatedAt) return hit.url;
  if (hit) URL.revokeObjectURL(hit.url);
  const url = URL.createObjectURL(p.image);
  urls.set(p.id, { at: p.updatedAt, url });
  return url;
}

/** Product photo, or a tile with the initials. Decorative: the name is always shown beside it. */
export function ProductThumb({ product, className }: { product: Pick<Product, "id" | "name" | "image" | "updatedAt">; className?: string }) {
  const url = urlFor(product);
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-lg bg-sand text-ink/50", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- local blob, nothing for next/image to optimise
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <span aria-hidden className="text-[length:inherit] font-extrabold">{product.name.trim().slice(0, 2).toUpperCase()}</span>
      )}
    </span>
  );
}
