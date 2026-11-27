import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { AppError, notFound } from "../../errors/AppError.js";
import { Prisma } from "../../generated/prisma/client.js";
import { writeAudit, type Db } from "../../lib/audit.js";
import { detectImageType } from "../../lib/fileType.js";
import type { AccessTokenClaims } from "../../lib/jwt.js";
import { pageArgs, pageMeta } from "../../lib/pagination.js";
import type { PrismaClient } from "../../lib/prisma.js";
import { slugify, uniqueSlug } from "../../lib/slug.js";
import type { FileStorage } from "../../lib/storage.js";
import type {
  createProductBody,
  listProductsQuery,
  updateProductBody,
  updateVariantBody,
  variantBody,
} from "./products.schemas.js";

type ListQuery = z.output<typeof listProductsQuery>;

/** Turns "-updatedAt" into { updatedAt: "desc" }. Only allow-listed fields reach here (see schema). */
function toOrderBy(
  sort: ListQuery["sort"]
): Prisma.ProductOrderByWithRelationInput {
  const descending = sort.startsWith("-");
  const field = (descending ? sort.slice(1) : sort) as
    "name" | "createdAt" | "updatedAt";
  return { [field]: descending ? "desc" : "asc" };
}

/** When a create/update hits the UNIQUE index on SKU, say which SKU in plain words. */
function skuTakenError(error: unknown): AppError | null {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002" &&
    JSON.stringify(error.meta ?? {}).includes("sku")
  ) {
    return new AppError(
      409,
      "SKU_TAKEN",
      "A variant with this SKU already exists"
    );
  }
  return null;
}

async function withSkuCheck<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw skuTakenError(error) ?? error;
  }
}

export function createProductsService({
  prisma,
  storage,
}: {
  prisma: PrismaClient;
  storage: FileStorage;
}) {
  async function requireProduct(id: string) {
    const product = await prisma.product.findUnique({ where: { id } });
    if (!product) throw notFound("Product");
    return product;
  }

  async function requireVariant(productId: string, variantId: string) {
    const variant = await prisma.productVariant.findFirst({
      where: { id: variantId, productId },
    });
    if (!variant) throw notFound("Variant");
    return variant;
  }

  async function assertCategoryExists(categoryId: string | null | undefined) {
    if (!categoryId) return;
    const category = await prisma.category.findUnique({
      where: { id: categoryId },
    });
    if (!category)
      throw new AppError(
        400,
        "CATEGORY_NOT_FOUND",
        "That category doesn't exist"
      );
  }

  /**
   * Marketplace listings show the variant's price unless they have their own override.
   * When the base price changes, every listing that uses it must be pushed again.
   */
  function markListingsForResync(db: Db, variantId: string) {
    return db.listing.updateMany({
      where: { variantId, priceOverrideCents: null },
      data: { syncStatus: "PENDING" },
    });
  }

  /** Everything the product page shows: variants with stock totals, images, recent history. */
  async function getProduct(id: string) {
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true } },
        media: { orderBy: { sortOrder: "asc" } },
        variants: {
          // Variants created together share a timestamp, so SKU breaks ties (a stable order).
          orderBy: [{ createdAt: "asc" }, { sku: "asc" }],
          include: {
            inventoryLevels: { select: { onHand: true, reserved: true } },
            _count: { select: { listings: true } },
          },
        },
      },
    });
    if (!product) throw notFound("Product");

    const activity = await prisma.auditLog.findMany({
      where: {
        OR: [
          { entityType: "product", entityId: id },
          {
            entityType: "variant",
            entityId: { in: product.variants.map((v) => v.id) },
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { actor: { select: { name: true } } },
    });

    return {
      ...product,
      variants: product.variants.map(
        ({ inventoryLevels, _count, ...variant }) => {
          const onHand = inventoryLevels.reduce(
            (sum, level) => sum + level.onHand,
            0
          );
          const reserved = inventoryLevels.reduce(
            (sum, level) => sum + level.reserved,
            0
          );
          return {
            ...variant,
            stock: { onHand, reserved, available: onHand - reserved },
            listingCount: _count.listings,
          };
        }
      ),
      activity: activity.map((entry) => ({
        id: entry.id,
        action: entry.action,
        summary: entry.summary,
        actorName: entry.actor?.name ?? "System",
        createdAt: entry.createdAt,
      })),
    };
  }

  return {
    get: getProduct,

    /** Variants matching a SKU or product name, with their price and total available stock. */
    async searchVariants(q: string, activeOnly: boolean) {
      const variants = await prisma.productVariant.findMany({
        where: {
          OR: [
            { sku: { contains: q, mode: "insensitive" } },
            { product: { name: { contains: q, mode: "insensitive" } } },
          ],
          product: activeOnly ? { status: "ACTIVE" } : undefined,
        },
        orderBy: { sku: "asc" },
        take: 15,
        include: {
          product: { select: { id: true, name: true, status: true } },
          inventoryLevels: { select: { onHand: true, reserved: true } },
        },
      });
      return variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        name: v.name,
        priceCents: v.priceCents,
        product: v.product,
        available: v.inventoryLevels.reduce(
          (sum, l) => sum + l.onHand - l.reserved,
          0
        ),
      }));
    },

    async list(query: ListQuery) {
      const where: Prisma.ProductWhereInput = {
        status: query.status,
        categoryId: query.categoryId,
        brand: query.brand
          ? { equals: query.brand, mode: "insensitive" }
          : undefined,
        // Name, brand or any variant's SKU. The trigram indexes make these partial matches fast.
        OR: query.search
          ? [
              { name: { contains: query.search, mode: "insensitive" } },
              { brand: { contains: query.search, mode: "insensitive" } },
              {
                variants: {
                  some: {
                    sku: { contains: query.search, mode: "insensitive" },
                  },
                },
              },
            ]
          : undefined,
      };

      const [products, total] = await Promise.all([
        prisma.product.findMany({
          where,
          orderBy: toOrderBy(query.sort),
          ...pageArgs(query.page, query.pageSize),
          // Only what the table shows: no descriptions, no full variant rows.
          select: {
            id: true,
            name: true,
            slug: true,
            brand: true,
            status: true,
            updatedAt: true,
            category: { select: { id: true, name: true } },
            media: {
              select: { url: true, alt: true },
              orderBy: { sortOrder: "asc" },
              take: 1,
            },
            variants: { select: { priceCents: true } },
          },
        }),
        prisma.product.count({ where }),
      ]);

      return {
        data: products.map(({ variants, media, ...product }) => {
          const prices = variants.map((v) => v.priceCents);
          return {
            ...product,
            image: media[0] ?? null,
            variantCount: variants.length,
            minPriceCents: prices.length ? Math.min(...prices) : null,
            maxPriceCents: prices.length ? Math.max(...prices) : null,
          };
        }),
        meta: pageMeta(query.page, query.pageSize, total),
      };
    },

    /** Creates the product and all its variants together: either everything is saved or nothing. */
    async create(
      caller: AccessTokenClaims,
      body: z.output<typeof createProductBody>
    ) {
      await assertCategoryExists(body.categoryId);
      const slug = await uniqueSlug(slugify(body.name), async (s) =>
        Boolean(await prisma.product.findUnique({ where: { slug: s } }))
      );
      const { variants, ...fields } = body;

      const product = await withSkuCheck(() =>
        prisma.$transaction(async (tx) => {
          const created = await tx.product.create({
            data: { ...fields, slug, variants: { create: variants } },
          });
          await writeAudit(tx, {
            actorId: caller.userId,
            action: "product.created",
            entityType: "product",
            entityId: created.id,
            summary: `Created product ${created.name} with ${variants.length} variant(s)`,
            after: { status: created.status, skus: variants.map((v) => v.sku) },
          });
          return created;
        })
      );
      return getProduct(product.id);
    },

    async update(
      caller: AccessTokenClaims,
      id: string,
      body: z.output<typeof updateProductBody>
    ) {
      const before = await requireProduct(id);
      await assertCategoryExists(body.categoryId);

      await prisma.$transaction(async (tx) => {
        const product = await tx.product.update({ where: { id }, data: body });
        const statusChanged = body.status && body.status !== before.status;
        await writeAudit(tx, {
          actorId: caller.userId,
          action: statusChanged ? "product.status_changed" : "product.updated",
          entityType: "product",
          entityId: id,
          summary: statusChanged
            ? `Changed ${product.name} from ${before.status} to ${product.status}`
            : `Updated product ${product.name}`,
          before: {
            name: before.name,
            status: before.status,
            categoryId: before.categoryId,
          },
          after: {
            name: product.name,
            status: product.status,
            categoryId: product.categoryId,
          },
        });
      });
      return getProduct(id);
    },

    async addVariant(
      caller: AccessTokenClaims,
      productId: string,
      body: z.output<typeof variantBody>
    ) {
      const product = await requireProduct(productId);
      return withSkuCheck(() =>
        prisma.$transaction(async (tx) => {
          const variant = await tx.productVariant.create({
            data: { ...body, productId },
          });
          await writeAudit(tx, {
            actorId: caller.userId,
            action: "variant.created",
            entityType: "variant",
            entityId: variant.id,
            summary: `Added variant ${variant.sku} to ${product.name}`,
          });
          return variant;
        })
      );
    },

    async updateVariant(
      caller: AccessTokenClaims,
      productId: string,
      variantId: string,
      body: z.output<typeof updateVariantBody>
    ) {
      const before = await requireVariant(productId, variantId);
      return withSkuCheck(() =>
        prisma.$transaction(async (tx) => {
          const variant = await tx.productVariant.update({
            where: { id: variantId },
            data: body,
          });
          const priceChanged =
            body.priceCents !== undefined &&
            body.priceCents !== before.priceCents;
          if (priceChanged) await markListingsForResync(tx, variantId);

          await writeAudit(tx, {
            actorId: caller.userId,
            action: priceChanged ? "variant.price_changed" : "variant.updated",
            entityType: "variant",
            entityId: variantId,
            summary: priceChanged
              ? `Changed price of ${variant.sku} from ${(before.priceCents / 100).toFixed(2)} to ${(variant.priceCents / 100).toFixed(2)}`
              : `Updated variant ${variant.sku}`,
            before: { sku: before.sku, priceCents: before.priceCents },
            after: { sku: variant.sku, priceCents: variant.priceCents },
          });
          return variant;
        })
      );
    },

    /**
     * Deleting a sold variant would break order history, so it's refused (archive the product instead).
     * A product also always keeps at least one variant.
     */
    async deleteVariant(
      caller: AccessTokenClaims,
      productId: string,
      variantId: string
    ) {
      const variant = await requireVariant(productId, variantId);
      const [orderLines, siblings] = await Promise.all([
        prisma.orderItem.count({ where: { variantId } }),
        prisma.productVariant.count({ where: { productId } }),
      ]);
      if (orderLines > 0) {
        throw new AppError(
          409,
          "VARIANT_HAS_ORDERS",
          "This variant has orders, so it can't be deleted. Archive the product instead."
        );
      }
      if (siblings <= 1) {
        throw new AppError(
          409,
          "LAST_VARIANT",
          "A product needs at least one variant"
        );
      }
      await prisma.$transaction(async (tx) => {
        await tx.productVariant.delete({ where: { id: variantId } });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "variant.deleted",
          entityType: "product",
          entityId: productId,
          summary: `Deleted variant ${variant.sku}`,
        });
      });
    },

    /** Checks the file's real type, stores it, then records it (added at the end of the gallery). */
    async addImage(
      caller: AccessTokenClaims,
      productId: string,
      file: { buffer: Buffer; originalname: string }
    ) {
      const product = await requireProduct(productId);
      const type = detectImageType(file.buffer);
      if (!type) {
        throw new AppError(
          400,
          "UNSUPPORTED_FILE_TYPE",
          "Upload a JPEG, PNG or WebP image"
        );
      }

      const storageKey = `products/${productId}/${randomUUID()}.${type.extension}`;
      const { url } = await storage.savePublic(
        storageKey,
        file.buffer,
        type.mimeType
      );

      try {
        return await prisma.$transaction(async (tx) => {
          const last = await tx.productMedia.aggregate({
            where: { productId },
            _max: { sortOrder: true },
          });
          const media = await tx.productMedia.create({
            data: {
              productId,
              url,
              storageKey,
              alt: product.name,
              sortOrder: (last._max.sortOrder ?? -1) + 1,
            },
          });
          await writeAudit(tx, {
            actorId: caller.userId,
            action: "product.image_added",
            entityType: "product",
            entityId: productId,
            summary: `Added an image to ${product.name}`,
          });
          return media;
        });
      } catch (error) {
        // Don't leave an orphan file if the database write failed.
        await storage.deletePublic(storageKey).catch(() => undefined);
        throw error;
      }
    },

    async deleteImage(
      caller: AccessTokenClaims,
      productId: string,
      mediaId: string
    ) {
      const media = await prisma.productMedia.findFirst({
        where: { id: mediaId, productId },
      });
      if (!media) throw notFound("Image");
      await prisma.$transaction(async (tx) => {
        await tx.productMedia.delete({ where: { id: mediaId } });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "product.image_removed",
          entityType: "product",
          entityId: productId,
          summary: "Removed a product image",
        });
      });
      // The row is gone first; if deleting the file fails we only leave an unused file, not a broken image.
      if (media.storageKey)
        await storage.deletePublic(media.storageKey).catch(() => undefined);
    },

    /** Saves a new gallery order. `mediaIds` must list exactly this product's images. */
    async reorderImages(productId: string, mediaIds: string[]) {
      await requireProduct(productId);
      const existing = await prisma.productMedia.findMany({
        where: { productId },
        select: { id: true },
      });
      const sameSet =
        existing.length === mediaIds.length &&
        new Set(mediaIds).size === mediaIds.length &&
        existing.every((m) => mediaIds.includes(m.id));
      if (!sameSet) {
        throw new AppError(
          400,
          "INVALID_ORDER",
          "Send every image of this product exactly once"
        );
      }
      await prisma.$transaction(
        mediaIds.map((id, index) =>
          prisma.productMedia.update({
            where: { id },
            data: { sortOrder: index },
          })
        )
      );
    },
  };
}

export type ProductsService = ReturnType<typeof createProductsService>;
