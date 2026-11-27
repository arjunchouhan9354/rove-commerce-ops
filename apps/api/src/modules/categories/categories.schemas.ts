import { z } from "zod";

export const categoryBody = z
  .object({
    name: z.string().trim().min(2).max(80),
    parentId: z.uuid().nullable().default(null),
  })
  .strict();

export const updateCategoryBody = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    parentId: z.uuid().nullable().optional(),
  })
  .strict();

export const categoryIdParams = z.object({ id: z.uuid() });
