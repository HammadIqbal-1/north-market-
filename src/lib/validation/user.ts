import { z } from "zod";

export const userSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60, "Keep the name under 60 characters"),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, "Use 3 to 30 letters, numbers, dots, dashes or underscores"),
  role: z.enum(["owner", "warehouse"]),
  warehouseIds: z.array(z.string()),
});

export type UserInput = z.infer<typeof userSchema>;
