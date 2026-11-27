import { z } from "zod";
import { Role } from "../../generated/prisma/enums.js";
import { pageQuery } from "../../lib/pagination.js";

const role = z.enum(Role);

/** At least 10 characters with a letter and a number. */
const password = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(200)
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/\d/, "Password must contain a number");

export const listUsersQuery = z.object({
  ...pageQuery,
  search: z.string().trim().max(100).optional(),
  role: role.optional(),
  status: z.enum(["active", "inactive", "all"]).default("all"),
});

export const createUserBody = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((email) => email.toLowerCase()),
    name: z.string().trim().min(2).max(100),
    role,
    password,
  })
  .strict();

export const updateUserBody = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    role: role.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: "Send at least one field to change",
  });

export const userIdParams = z.object({ id: z.uuid() });
