import { z } from "zod";

const amount = (empty: string) => z.string().trim().min(1, empty).transform(Number).pipe(z.number("Enter a number").min(0, "Must be 0 or more"));

export const productSchema = z.object({
  name: z.string().trim().min(1, "Enter a product name"),
  sku: z.string().trim().min(1, "Enter a SKU").max(40, "Keep the SKU under 40 characters"),
  barcode: z.string().trim().transform((v) => v || undefined),
  category: z.string().trim().min(1, "Enter a category"),
  purchasePrice: amount("Enter the purchase cost"),
  sellingPrice: amount("Enter the selling price"),
  reorderLevel: z.string().trim().min(1, "Enter a low-stock level").transform(Number).pipe(z.number("Enter a number").int("Use a whole number").min(0, "Must be 0 or more")),
  active: z.boolean(),
});

export type ProductInput = z.infer<typeof productSchema>;
