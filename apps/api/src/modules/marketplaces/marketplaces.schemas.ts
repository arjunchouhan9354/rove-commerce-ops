import { z } from "zod";
import { SyncStatus } from "../../generated/prisma/enums.js";
import { pageQuery } from "../../lib/pagination.js";

const units = z
  .number()
  .int("must be a whole number")
  .min(0, "can't be negative")
  .max(100_000);
const cents = z
  .number()
  .int("must be whole cents")
  .min(0, "can't be negative")
  .max(100_000_000);

export const listListingsQuery = z.object({
  ...pageQuery,
  marketplaceId: z.uuid().optional(),
  status: z.enum(SyncStatus).optional(),
  search: z.string().trim().max(100).optional(),
});

export const createListingBody = z
  .object({
    variantId: z.uuid(),
    marketplaceId: z.uuid(),
    priceOverrideCents: cents.nullable().default(null),
    stockBuffer: units.default(0),
    stockOverride: units.nullable().default(null),
  })
  .strict();

export const updateListingBody = z
  .object({
    priceOverrideCents: cents.nullable().optional(),
    stockBuffer: units.optional(),
    stockOverride: units.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const runsQuery = z.object({
  marketplaceId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(15),
});

export const idParams = z.object({ id: z.uuid() });
