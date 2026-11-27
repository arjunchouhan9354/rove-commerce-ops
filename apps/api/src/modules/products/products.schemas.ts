import { z } from "zod";
import { ProductStatus } from "../../generated/prisma/enums.js";
import { pageQuery } from "../../lib/pagination.js";

/** Money is always whole cents: $12.99 → 1299. */
// Error messages are written to follow the field name the UI shows, e.g. "Variant 1 SKU: must be…".
const cents = z
  .number("must be a number")
  .int("must be whole cents")
  .min(0, "can't be negative")
  .max(100_000_000, "is too large");

const sku = z
  .string()
  .trim()
  .min(2, "must be at least 2 characters")
  .max(40, "must be 40 characters or fewer")
  .regex(
    /^[A-Za-z0-9._-]+$/,
    "may only contain letters, numbers, dot, dash and underscore"
  )
  .transform((value) => value.toUpperCase());

/** Option values such as { "Color": "Black", "Capacity": "64GB" }. */
const attributes = z
  .record(z.string().trim().min(1).max(40), z.string().trim().min(1).max(60))
  .refine((value) => Object.keys(value).length <= 10, "At most 10 attributes")
  .default({});

const variantName = z
  .string()
  .trim()
  .min(1, "is required")
  .max(100, "must be 100 characters or fewer");

export const variantBody = z
  .object({
    sku,
    name: variantName,
    attributes,
    priceCents: cents,
    compareAtCents: cents.nullable().default(null),
    costCents: cents.nullable().default(null),
    barcode: z.string().trim().max(40).nullable().default(null),
  })
  .strict();

export const updateVariantBody = z
  .object({
    sku: sku.optional(),
    name: variantName.optional(),
    attributes: attributes.optional(),
    priceCents: cents.optional(),
    compareAtCents: cents.nullable().optional(),
    costCents: cents.nullable().optional(),
    barcode: z.string().trim().max(40).nullable().optional(),
  })
  .strict();

const productFields = {
  name: z
    .string()
    .trim()
    .min(2, "must be at least 2 characters")
    .max(150, "must be 150 characters or fewer"),
  description: z.string().trim().max(5000).nullable(),
  brand: z.string().trim().max(80).nullable(),
  status: z.enum(ProductStatus),
  categoryId: z.uuid().nullable(),
};

export const createProductBody = z
  .object({
    name: productFields.name,
    description: productFields.description.default(null),
    brand: productFields.brand.default(null),
    status: productFields.status.default("DRAFT"),
    categoryId: productFields.categoryId.default(null),
    variants: z.array(variantBody).min(1, "Add at least one variant").max(50),
  })
  .strict()
  .refine(
    (body) =>
      new Set(body.variants.map((v) => v.sku)).size === body.variants.length,
    { message: "Each variant needs its own SKU", path: ["variants"] }
  );

export const updateProductBody = z
  .object({
    name: productFields.name.optional(),
    description: productFields.description.optional(),
    brand: productFields.brand.optional(),
    status: productFields.status.optional(),
    categoryId: productFields.categoryId.optional(),
  })
  .strict();

/** Sorting by any of these; a leading "-" means newest/biggest first. Anything else is rejected. */
const SORTS = [
  "name",
  "-name",
  "createdAt",
  "-createdAt",
  "updatedAt",
  "-updatedAt",
] as const;

export const listProductsQuery = z.object({
  ...pageQuery,
  search: z.string().trim().max(100).optional(),
  status: z.enum(ProductStatus).optional(),
  categoryId: z.uuid().optional(),
  brand: z.string().trim().max(80).optional(),
  sort: z.enum(SORTS).default("-updatedAt"),
});

export const reorderMediaBody = z
  .object({ mediaIds: z.array(z.uuid()).min(1).max(50) })
  .strict();

export const productIdParams = z.object({ id: z.uuid() });
export const variantParams = z.object({ id: z.uuid(), variantId: z.uuid() });
export const mediaParams = z.object({ id: z.uuid(), mediaId: z.uuid() });

/** Find sellable variants by SKU or product name, e.g. for adding lines to an order. */
export const searchVariantsQuery = z.object({
  q: z.string().trim().min(1).max(100),
  activeOnly: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
});
