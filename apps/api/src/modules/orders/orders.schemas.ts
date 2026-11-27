import { z } from "zod";
import { OrderStatus } from "../../generated/prisma/enums.js";
import { pageQuery } from "../../lib/pagination.js";

export const listOrdersQuery = z.object({
  ...pageQuery,
  /** Order number, customer name or email (partial). */
  search: z.string().trim().max(100).optional(),
  status: z.enum(OrderStatus).optional(),
  /** A marketplace id, or "manual" for orders created in this app. */
  marketplaceId: z.union([z.uuid(), z.literal("manual")]).optional(),
  warehouseId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  /** Placed on or after / before these dates (YYYY-MM-DD). */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export const createOrderBody = z
  .object({
    customerId: z.uuid(),
    warehouseId: z.uuid(),
    items: z
      .array(
        z
          .object({
            variantId: z.uuid(),
            quantity: z
              .number()
              .int("must be a whole number")
              .min(1, "must be at least 1")
              .max(1000),
          })
          .strict()
      )
      .min(1, "Add at least one item")
      .max(50),
    shippingCents: z.number().int().min(0).max(100_000).default(0),
  })
  .strict();

/**
 * Move an order to its next status. `version` is the version the user was looking at:
 * if the order changed since, the request is refused instead of overwriting someone's change.
 */
export const changeStatusBody = z
  .object({
    status: z.enum(OrderStatus),
    version: z.number().int().min(1),
    note: z.string().trim().max(500).nullable().default(null),
    trackingNumber: z.string().trim().max(60).nullable().default(null),
    cancelReason: z.string().trim().max(300).nullable().default(null),
  })
  .strict()
  .refine((body) => body.status !== "CANCELLED" || Boolean(body.cancelReason), {
    message: "Give a reason for cancelling",
    path: ["cancelReason"],
  });

export const orderIdParams = z.object({ id: z.uuid() });
