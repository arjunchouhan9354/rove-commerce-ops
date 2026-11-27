import { z } from "zod";

export const loginBody = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((email) => email.toLowerCase()),
    password: z.string().min(1, "Password is required").max(200),
  })
  .strict();

export const sessionIdParams = z.object({ id: z.uuid() });
