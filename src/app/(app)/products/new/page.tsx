"use client";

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
      <h1 className="mb-5 text-3xl font-extrabold tracking-tight">New product</h1>
      <ProductForm categories={categories} />
    </div>
  );
}
