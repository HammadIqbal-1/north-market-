import { z } from "zod";

/** Form for adding a person. Their email is how they sign in; they choose their own password with the code we email them. */
export const userSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60, "Keep the name under 60 characters"),
  email: z.email("Enter a valid email address").max(120, "That email is too long").transform((v) => v.toLowerCase()),
  role: z.enum(["owner", "warehouse"]),
  warehouseIds: z.array(z.string()),
  /** What this person does, for example "Counter staff". Optional. */
  jobTitle: z.string().trim().max(60, "Keep the job title under 60 characters").default(""),
});

export type UserInput = z.infer<typeof userSchema>;
