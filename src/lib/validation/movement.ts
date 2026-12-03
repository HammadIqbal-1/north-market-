import { z } from "zod";

export const movementFormSchema = z
  .object({
    op: z.enum(["stock_in", "stock_out", "adjustment"]),
    quantity: z.string().trim().min(1, "Enter a quantity").transform(Number).pipe(z.number("Enter a number").int("Use a whole number").min(0, "Must be 0 or more")),
    reason: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    if (v.op !== "adjustment" && v.quantity < 1) ctx.addIssue({ code: "custom", path: ["quantity"], message: "Must be at least 1" });
    if (v.op === "adjustment" && !v.reason) ctx.addIssue({ code: "custom", path: ["reason"], message: "Say why you're adjusting this stock" });
  });
