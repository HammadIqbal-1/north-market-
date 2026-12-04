import { z } from "zod";

export const warehouseSchema = z.object({
  name: z.string().trim().min(1, "Enter a warehouse name").max(40, "Keep the name under 40 characters"),
  // The code appears in bill and transfer numbers (S-WH1-0001), so keep it short and tidy.
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, "Use 2 to 6 letters or numbers"),
});

export type WarehouseInput = z.infer<typeof warehouseSchema>;
