import { z } from "zod";
import { MovementType } from "../../generated/prisma/enums.js";
import { pageQuery } from "../../lib/pagination.js";

const units = z
  .number("must be a number")
  .int("must be a whole number")
  .max(100_000, "is too large");

export const ADJUST_REASONS = [
  "RECEIVED",
  "COUNT_CORRECTION",
  "DAMAGED",
  "LOST",
  "RETURNED",
  "OTHER",
] as const;

export const listStockQuery = z.object({
  ...pageQuery,
  search: z.string().trim().max(100).optional(),
  warehouseId: z.uuid().optional(),
  /** ?lowStock=true shows only rows below their threshold */
  lowStock: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

export const summaryQuery = z.object({ warehouseId: z.uuid().optional() });

export const adjustBody = z
  .object({
    variantId: z.uuid(),
    warehouseId: z.uuid(),
    /** Signed: +20 received, -2 damaged. */
    quantity: units.refine((n) => n !== 0, "can't be zero"),
    reason: z.enum(ADJUST_REASONS),
    note: z.string().trim().max(300).nullable().default(null),
  })
  .strict();

export const transferBody = z
  .object({
    variantId: z.uuid(),
    fromWarehouseId: z.uuid(),
    toWarehouseId: z.uuid(),
    quantity: units.min(1, "must be at least 1"),
    note: z.string().trim().max(300).nullable().default(null),
  })
  .strict()
  .refine((body) => body.fromWarehouseId !== body.toWarehouseId, {
    message: "Pick two different warehouses",
    path: ["toWarehouseId"],
  });

export const thresholdBody = z
  .object({
    variantId: z.uuid(),
    warehouseId: z.uuid(),
    lowStockThreshold: units.min(0, "can't be negative"),
  })
  .strict();

export const movementsQuery = z.object({
  variantId: z.uuid().optional(),
  warehouseId: z.uuid().optional(),
  type: z.enum(MovementType).optional(),
  /** The id of the last movement already shown ("load more"). */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const variantIdParams = z.object({ variantId: z.uuid() });
