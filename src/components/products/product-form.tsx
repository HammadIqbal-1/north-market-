"use client";

import { useRouter } from "next/navigation";
import { Camera, ImagePlus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { ProductThumb } from "@/components/products/product-thumb";
import { useCameraSupported } from "@/components/scan/camera-scanner";
import { CameraScanner } from "@/components/scan/lazy-camera-scanner";
import { Button, ButtonLink } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { createProductWithStock, DuplicateBarcodeError, DuplicateSkuError, newUniqueBarcode, saveProduct } from "@/db/repositories/products";
import { useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { shrinkImage } from "@/lib/image";
import { productSchema } from "@/lib/validation/product";
import { z } from "zod";
import type { Product } from "@/types/inventory";

type Errors = Partial<Record<string, string>>;

export function ProductForm({ product, readOnly = false, hideCost = false, categories = [] }: { product?: Product; readOnly?: boolean; hideCost?: boolean; categories?: string[] }) {
  const router = useRouter();
  const { id: userId } = useSession();
  const { active: warehouse } = useActiveWarehouse();
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // What the inputs started from. A sync can change `product` while the form is open; saving must not put these old values back.
  const [opened, setOpened] = useState(product);
  const [barcode, setBarcode] = useState(product?.barcode ?? "");
  const [camera, setCamera] = useState(false);
  const cameraSupported = useCameraSupported();
  // undefined = keep what is saved, null = remove, otherwise the newly picked photo.
  const [photo, setPhoto] = useState<{ blob: Blob | null; at: number } | undefined>();
  const fileRef = useRef<HTMLInputElement>(null);
  const shown = photo ? photo.blob : product?.image;

  async function pick(file?: File) {
    if (!file) return;
    try {
      setPhoto({ blob: await shrinkImage(file), at: Date.now() });
      setSaved(false);
    } catch {
      setErrors({ form: "Couldn't read that photo. Try a different one." });
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const parsed = productSchema.safeParse({
      name: f.get("name"), sku: f.get("sku"), barcode: f.get("barcode") ?? "", category: f.get("category"),
      purchasePrice: f.get("purchasePrice"), sellingPrice: f.get("sellingPrice"), reorderLevel: f.get("reorderLevel"),
      active: f.get("active") === "on",
    });
    if (!parsed.success) {
      const fe = z.flattenError(parsed.error).fieldErrors as Record<string, string[]>;
      return setErrors(Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v[0]])));
    }
    const qtyText = String(f.get("openingStock") ?? "").trim();
    const quantity = qtyText === "" ? 0 : Number(qtyText);
    if (!product && (!Number.isInteger(quantity) || quantity < 0)) return setErrors({ openingStock: "Use a whole number, 0 or more" });
    setErrors({});
    setSaving(true);
    try {
      const saved = product
        ? await saveProduct(parsed.data, product.id, photo?.blob, opened)
        : await createProductWithStock(parsed.data, userId, warehouse ? { warehouseId: warehouse.id, quantity } : undefined, photo?.blob);
      // The inputs still hold what was submitted, so that is what the next save compares with.
      if (product) { setOpened({ ...product, ...parsed.data }); setSaved(true); }
      else router.replace(`/products/${saved.id}`);
    } catch (err) {
      setErrors(err instanceof DuplicateSkuError ? { sku: err.message } : err instanceof DuplicateBarcodeError ? { barcode: err.message } : { form: "Couldn't save on this device. Try again." });
    } finally {
      setSaving(false);
    }
  }

  const common = { readOnly, onChange: () => setSaved(false) };
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 card p-4 md:p-6">
      <div className="flex items-center gap-4">
        <ProductThumb product={{ id: product?.id ?? "new", name: product?.name || "New", image: shown ?? undefined, updatedAt: photo?.at ?? product?.updatedAt ?? 0 }} className="size-24 text-3xl" />
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}><ImagePlus aria-hidden className="size-5" />{shown ? "Change photo" : "Add photo"}</Button>
            {shown && <Button type="button" variant="secondary" onClick={() => { setPhoto({ blob: null, at: Date.now() }); setSaved(false); }}>Remove</Button>}
          </div>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <TextField label="Product name" name="name" defaultValue={product?.name} error={errors.name} autoComplete="off" className="md:col-span-2" {...common} />
        <TextField label="SKU" name="sku" defaultValue={product?.sku} error={errors.sku} autoComplete="off" {...common} />
        <div className="flex items-start gap-2">
          <TextField
            label="Barcode (optional)" name="barcode" value={barcode} error={errors.barcode} inputMode="numeric" autoComplete="off" className="min-w-0 flex-1"
            readOnly={readOnly} onChange={(e) => { setBarcode(e.target.value); setSaved(false); }}
          />
          {!readOnly && (
            <>
              {cameraSupported && (
                <Button type="button" variant="secondary" aria-label="Scan barcode with camera" onClick={() => setCamera(true)} className="mt-[26px] h-12 px-3.5"><Camera aria-hidden className="size-5" /></Button>
              )}
              <Button type="button" variant="secondary" onClick={async () => { setBarcode(await newUniqueBarcode()); setSaved(false); }} className="mt-[26px] h-12">Generate</Button>
            </>
          )}
        </div>
        <TextField label="Category" name="category" defaultValue={product?.category} error={errors.category} list="categories" autoComplete="off" {...common} />
        <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        {!product && warehouse && (
          <TextField label={`Pieces in stock in ${warehouse.name}`} name="openingStock" defaultValue="0" error={errors.openingStock} inputMode="numeric" hint="How many you have right now. You can change it later with Stock in, Stock out or Adjust." autoComplete="off" />
        )}
        <TextField label="Low-stock level" name="reorderLevel" defaultValue={product?.reorderLevel} error={errors.reorderLevel} inputMode="numeric" hint="Flag the product when combined stock reaches this number." {...common} />
        {!hideCost && <TextField label="Purchase cost" name="purchasePrice" defaultValue={product?.purchasePrice} error={errors.purchasePrice} inputMode="decimal" {...common} />}
        <TextField label="Selling price" name="sellingPrice" defaultValue={product?.sellingPrice} error={errors.sellingPrice} inputMode="decimal" {...common} />
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input type="checkbox" name="active" defaultChecked={product?.active ?? true} disabled={readOnly} className="size-5 accent-ink" />
        Active — available for stock operations
      </label>
      {errors.form && <p role="alert" className="text-sm text-maple">{errors.form}</p>}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={saving}>{product ? "Save changes" : "Create product"}</Button>
          <ButtonLink href="/products" variant="secondary" size="lg">{product ? "Back to products" : "Cancel"}</ButtonLink>
          {saved && <span role="status" className="text-sm font-medium text-success">Saved on this device. It will sync when you&apos;re connected.</span>}
        </div>
      )}
      <CameraScanner open={camera} onClose={() => setCamera(false)} onScan={(code) => { setBarcode(code); setSaved(false); setCamera(false); }} />
    </form>
  );
}
