"use client";

import { BackLink } from "@/components/ui/back-link";
import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import { ProductForm } from "@/components/products/product-form";
import { db } from "@/db/local-db";
import { useSession } from "@/features/auth/session";

export default function NewProduct() {
  const { role } = useSession();
  const categories = useLiveQuery(async () => [...new Set((await db.products.toArray()).map((p) => p.category))].sort(), []);
  if (role !== "owner") return <p className="text-muted">Only owners can add products.</p>;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHero back={<BackLink href="/products">Products</BackLink>} title="New product" />
      <div className="mt-5" />
      <ProductForm categories={categories} />
    </div>
  );
}
